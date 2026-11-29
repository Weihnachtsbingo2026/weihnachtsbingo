// Sicherung eines Spiels als Excel-Datei (Export und Import), ohne Firebase.
//
// Die Datei hat zwei Tabellen:
//   „Felder“  Spalten Name | Nr | Feld   – pro Spieler 25 Zeilen untereinander (Nr = Position 1–25)
//   „Wörter“  Spalten Tag | Wort         – alle gezogenen Wörter, ein Wort pro Zeile
//
// Die Excel-Bibliothek (SheetJS) wird erst beim Exportieren/Importieren geladen.

import {
  CELL_COUNT, DAY_COUNT, MAX_WORDS_PER_DAY, MAX_NAME_LENGTH, cellsOf, cleanName, cleanWord, normalize,
} from "./bingo.js";

const XLSX_URL = "https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs";
export const SHEET_FIELDS = "Felder";
export const SHEET_WORDS = "Wörter";

let xlsxPromise = null;
function loadXlsx() {
  xlsxPromise ??= import(XLSX_URL).catch((err) => {
    xlsxPromise = null;
    throw new Error("Die Excel-Funktion konnte nicht geladen werden. Bist du online?", { cause: err });
  });
  return xlsxPromise;
}

/** Zeilen der beiden Tabellen (jeweils mit Kopfzeile). */
export function backupRows(boards, days) {
  const fields = [["Name", "Nr", "Feld"]];
  const sorted = [...boards].sort((a, b) => String(a.name).localeCompare(String(b.name), "de"));
  for (const b of sorted) {
    cellsOf(b).forEach((cell, i) => fields.push([String(b.name ?? ""), i + 1, cell]));
  }
  const words = [["Tag", "Wort"]];
  for (const n of [...days.keys()].sort((a, b) => a - b)) {
    for (const w of days.get(n)) words.push([n, w]);
  }
  return { fields, words };
}

/** Lädt das Spiel als .xlsx herunter. */
export async function exportGame(gameName, boards, days) {
  const XLSX = await loadXlsx();
  const { fields, words } = backupRows(boards, days);
  const wb = XLSX.utils.book_new();
  const wsFields = XLSX.utils.aoa_to_sheet(fields);
  wsFields["!cols"] = [{ wch: 22 }, { wch: 5 }, { wch: 30 }];
  const wsWords = XLSX.utils.aoa_to_sheet(words);
  wsWords["!cols"] = [{ wch: 5 }, { wch: 30 }];
  XLSX.utils.book_append_sheet(wb, wsFields, SHEET_FIELDS);
  XLSX.utils.book_append_sheet(wb, wsWords, SHEET_WORDS);
  const date = new Date().toISOString().slice(0, 10);
  const safe = String(gameName || "Spiel").replace(/[\\/:*?"<>|]+/g, "").trim() || "Spiel";
  XLSX.writeFile(wb, `Weihnachtsbingo ${safe} ${date}.xlsx`);
}

/** Liest eine Excel-Datei und gibt { players: [{ name, cells }], days: Map Tag → Wörter } zurück. Wirft bei Fehlern. */
export async function readBackupFile(file) {
  const XLSX = await loadXlsx();
  let wb;
  try {
    wb = XLSX.read(await file.arrayBuffer());
  } catch (err) {
    throw new Error("Die Datei ist keine lesbare Excel-Datei.", { cause: err });
  }
  const sheet = (name) => {
    const key = wb.SheetNames.find((s) => normalize(s) === normalize(name));
    if (!key) throw new Error(`In der Datei fehlt die Tabelle „${name}“.`);
    return XLSX.utils.sheet_to_json(wb.Sheets[key], { header: 1, defval: "", raw: false, blankrows: false });
  };
  return parseBackup(sheet(SHEET_FIELDS), sheet(SHEET_WORDS));
}

/** Prüft die Zeilen beider Tabellen (Kopfzeile zuerst). Gleiches Format wie backupRows(). */
export function parseBackup(fieldRows, wordRows) {
  // ---- Felder ----
  const fh = header(fieldRows, SHEET_FIELDS, ["name", "feld"], ["nr"]);
  const players = new Map(); // normalisierter Name → { name, cells, used, next }
  fieldRows.slice(1).forEach((row, i) => {
    const line = i + 2;
    const name = cleanName(cell(row, fh.name), MAX_NAME_LENGTH);
    const word = cleanWord(cell(row, fh.feld));
    const nrText = fh.nr >= 0 ? cell(row, fh.nr) : "";
    if (!name) {
      if (word) throw new Error(`Tabelle „${SHEET_FIELDS}“, Zeile ${line}: Der Name fehlt.`);
      return;
    }
    const key = normalize(name);
    if (!players.has(key)) players.set(key, { name, cells: Array(CELL_COUNT).fill(""), used: new Set(), next: 0 });
    const p = players.get(key);
    let pos;
    if (nrText) {
      const nr = Number(nrText);
      if (!Number.isInteger(nr) || nr < 1 || nr > CELL_COUNT) {
        throw new Error(`Tabelle „${SHEET_FIELDS}“, Zeile ${line}: Nr muss zwischen 1 und ${CELL_COUNT} liegen.`);
      }
      pos = nr - 1;
    } else {
      while (p.used.has(p.next)) p.next++;
      pos = p.next;
    }
    if (pos >= CELL_COUNT) throw new Error(`${name} hat mehr als ${CELL_COUNT} Felder.`);
    if (p.used.has(pos)) throw new Error(`${name} hat das Feld Nr. ${pos + 1} doppelt.`);
    p.used.add(pos);
    p.cells[pos] = word;
  });

  // ---- Wörter ----
  const wh = header(wordRows, SHEET_WORDS, ["tag", "wort"]);
  const days = new Map();
  wordRows.slice(1).forEach((row, i) => {
    const line = i + 2;
    const word = cleanWord(cell(row, wh.wort));
    const tagText = cell(row, wh.tag);
    if (!word && !tagText) return;
    const n = Number(tagText);
    if (!Number.isInteger(n) || n < 1 || n > DAY_COUNT) {
      throw new Error(`Tabelle „${SHEET_WORDS}“, Zeile ${line}: Tag muss zwischen 1 und ${DAY_COUNT} liegen.`);
    }
    if (!word) return;
    const list = days.get(n) ?? [];
    if (list.some((w) => normalize(w) === normalize(word))) return;
    if (list.length >= MAX_WORDS_PER_DAY) {
      throw new Error(`Am ${n}. Dezember stehen mehr als ${MAX_WORDS_PER_DAY} Wörter.`);
    }
    list.push(word);
    days.set(n, list);
  });

  return { players: [...players.values()].map(({ name, cells }) => ({ name, cells })), days };
}

function cell(row, idx) {
  return idx >= 0 ? String(row[idx] ?? "").trim() : "";
}

/** Spaltenpositionen aus der Kopfzeile (Groß/Klein egal). */
function header(rows, sheetName, required, optional = []) {
  const head = (rows[0] ?? []).map((h) => normalize(h));
  const cols = {};
  for (const name of [...required, ...optional]) cols[name] = head.indexOf(name);
  const missing = required.filter((name) => cols[name] < 0);
  if (missing.length) {
    const label = (s) => s[0].toUpperCase() + s.slice(1);
    throw new Error(`Tabelle „${sheetName}“: Die erste Zeile braucht die Spalten ${required.map(label).join(", ")} `
      + `(es fehlt: ${missing.map(label).join(", ")}).`);
  }
  return cols;
}
