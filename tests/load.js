// Lädt die App-Skripte (klassische <script>-Dateien) in eine Sandbox, ohne sie umzubauen
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

// Platzhalter für DOM-Objekte: jede Eigenschaft und jeder Aufruf geht ins Leere
function dummy() {
  const store = {};
  return new Proxy(function () {}, {
    get: (_, key) => {
      if (key === Symbol.toPrimitive) return () => "";
      if (!(key in store)) store[key] = dummy();
      return store[key];
    },
    set: (_, key, value) => { store[key] = value; return true; },
    apply: () => dummy(),
  });
}

module.exports = function load(...files) {
  const elements = {};
  const document = dummy();
  document.getElementById = (id) => (elements[id] ??= dummy());
  const context = vm.createContext({
    document, navigator: {}, localStorage: dummy(), console, Intl,
    setInterval() {}, setTimeout() {}, addEventListener() {},
    t: (text, vars = {}) => text.replace(/\{(\w+)\}/g, (_, k) => vars[k]),
  });
  context.window = context;
  for (const file of files) {
    const code = fs.readFileSync(path.join(__dirname, "..", "js", file), "utf8");
    vm.runInContext(code, context, { filename: file });
  }
  // Ergebnis per JSON kopieren, damit deepStrictEqual über die Sandbox-Grenze passt
  return (expression) => {
    const result = vm.runInContext(expression, context);
    return result === undefined ? result : JSON.parse(JSON.stringify(result));
  };
};
