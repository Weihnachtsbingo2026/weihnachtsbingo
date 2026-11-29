// Wird in index.html und admin.html als normales (nicht-Modul-)Skript im <head> geladen, vor allen Modulen:
//   <script src="js/lokal.js?v=VERSION"></script>
// Baut die Import-Map der Seite (es darf nur eine geben):
// 1. Cache-Schutz: Jedes eigene Modul wird als js/<datei>.js?v=VERSION geladen. Nach einem Update
//    (neue VERSION in index.html und admin.html) holt jeder Browser – auch Safari – die neuen Dateien.
// 2. Lokaler Testmodus (nur auf localhost): einschalten mit ?lokal, ausschalten mit ?lokal=aus.
//    Ersetzt Firebase durch eine Attrappe im Browser (js/test/), es geht nichts an die echte Datenbank.
(function () {
  var script = document.currentScript;
  var imports = {};

  var version = "";
  try {
    version = new URL(script.src).searchParams.get("v") || "";
  } catch (e) {}
  if (version) {
    ["account", "admin", "app", "backup", "bingo", "firebase", "firebase-config", "settings", "songs", "ui"]
      .forEach(function (name) {
        imports["./js/" + name + ".js"] = "./js/" + name + ".js?v=" + encodeURIComponent(version);
      });
  }

  if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) {
    try {
      var p = new URLSearchParams(location.search).get("lokal");
      if (p === "aus") localStorage.removeItem("bingoLokal");
      else if (p !== null) localStorage.setItem("bingoLokal", "1");
      if (localStorage.getItem("bingoLokal") === "1") {
        var sdk = "https://www.gstatic.com/firebasejs/10.14.1/";
        imports[sdk + "firebase-app.js"] = "./js/test/fake-app.js";
        imports[sdk + "firebase-auth.js"] = "./js/test/fake-auth.js";
        imports[sdk + "firebase-firestore.js"] = "./js/test/fake-firestore.js";
      }
    } catch (e) {}
  }

  if (!Object.keys(imports).length) return;
  var map = document.createElement("script");
  map.type = "importmap";
  map.textContent = JSON.stringify({ imports: imports });
  script.after(map);
})();
