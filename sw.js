// 画面に必要なファイルを保存し、オフラインでも開けるようにする。
// ファイルを変えたら VERSION を上げる。
const VERSION = 'warikan-v17';
const FILES = [
  './', 'index.html', 'src/style.css', 'src/app.js', 'src/logic/settle.js', 'manifest.webmanifest',
  'icons/favicon.png', 'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  // アイコンが未配置でも、他のファイルの保存は続ける
  e.waitUntil(caches.open(VERSION).then((c) => Promise.all(FILES.map((f) => c.add(f).catch(() => {})))));
  self.skipWaiting();
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request)));
});
