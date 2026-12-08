// Runs real Python (Pyodide) off the main thread, so a stuck loop can't freeze the game.
importScripts('../vendor/pyodide/pyodide.js');

const ready = (async () => {
  const py = await loadPyodide({ indexURL: new URL('../vendor/pyodide/', self.location).href });
  const src = await (await fetch(new URL('harness.py', self.location))).text();
  py.runPython(src);
  return py;
})();

ready
  .then(() => self.postMessage({ ready: true }))
  .catch((err) => self.postMessage({ loadError: String(err) }));

self.onmessage = async (e) => {
  const { id, code, setup, inspect } = e.data;
  try {
    const py = await ready;
    const fn = py.globals.get('run_player_code');
    const args = py.toPy(inspect || []);
    const out = fn(code, setup || '', args);
    args.destroy();
    fn.destroy();
    self.postMessage({ id, ok: true, result: JSON.parse(out) });
  } catch (err) {
    self.postMessage({ id, ok: false, message: String(err) });
  }
};
