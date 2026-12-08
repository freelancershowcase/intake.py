// Offline support: everything the game needs is cached on first visit.
// Bump VERSION whenever a file changes so phones pick up the new build.
const VERSION = 'intakepy-v0.2.0';
const FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/style.css',
  'js/levels.js',
  'js/python.js',
  'js/main.js',
  'js/scene.js',
  'js/py-worker.js',
  'js/harness.py',
  'assets/town.png',
  'assets/desk.png',
  'assets/wordmark.png',
  'assets/icon-192.png',
  'assets/icon-512.png',
  'assets/favicon.png',
  'fonts/pixelify-sans-latin-400-normal.woff2',
  'fonts/pixelify-sans-latin-500-normal.woff2',
  'fonts/atkinson-hyperlegible-next-latin-400-normal.woff2',
  'fonts/atkinson-hyperlegible-next-latin-500-normal.woff2',
  'fonts/atkinson-hyperlegible-mono-latin-400-normal.woff2',
  'fonts/atkinson-hyperlegible-mono-latin-500-normal.woff2',
  'vendor/pyodide/pyodide.js',
  'vendor/pyodide/pyodide.asm.js',
  'vendor/pyodide/pyodide.asm.wasm',
  'vendor/pyodide/python_stdlib.zip',
  'vendor/pyodide/pyodide-lock.json',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((hit) =>
      hit || fetch(e.request).then((res) => {
        if (res.ok && new URL(e.request.url).origin === location.origin) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(e.request, copy));
        }
        return res;
      })
    )
  );
});
