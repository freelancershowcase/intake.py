// Talks to the Python worker. If a script runs too long (an endless loop), the worker is
// stopped and a fresh one starts, so the game never freezes.
(function () {
  const LIMIT_MS = 4000;
  let worker = null;
  let ready = null;
  let status = 'idle';
  let seq = 0;
  const pending = new Map();
  const listeners = new Set();

  function setStatus(s) {
    status = s;
    listeners.forEach((fn) => fn(s));
  }

  function start() {
    setStatus('loading');
    worker = new Worker('js/py-worker.js');
    ready = new Promise((resolve, reject) => {
      worker.onmessage = (e) => {
        const d = e.data;
        if (d.ready) { setStatus('ready'); resolve(); return; }
        if (d.loadError) { setStatus('error'); reject(new Error(d.loadError)); return; }
        const p = pending.get(d.id);
        if (!p) return;
        pending.delete(d.id);
        clearTimeout(p.timer);
        if (d.ok) p.resolve(d.result);
        else p.resolve({ stdout: '', error: { type: 'SystemError', message: d.message, line: null }, values: {} });
      };
      worker.onerror = (err) => { setStatus('error'); reject(err); };
    });
    ready.catch(() => {});
  }

  async function run(code, setup = '', inspect = []) {
    if (!worker) start();
    await ready;
    return new Promise((resolve) => {
      const id = ++seq;
      const timer = setTimeout(() => {
        pending.delete(id);
        worker.terminate();
        worker = null;
        start();
        resolve({
          stdout: '',
          error: { type: 'TimeoutError', message: 'The script ran for more than 4 seconds and was stopped.', line: null },
          values: {},
        });
      }, LIMIT_MS);
      pending.set(id, { resolve, timer });
      worker.postMessage({ id, code, setup, inspect });
    });
  }

  self.Py = {
    start: () => { if (!worker) start(); },
    run,
    get status() { return status; },
    onStatus: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  };
})();
