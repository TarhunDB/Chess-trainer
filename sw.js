'use strict';
/* Офлайн: все файлы приложения в кэше. Новая версия скачивается рядом и включается только по кнопке «Обновить». */
importScripts('version.js');
const CACHE = 'trainer-' + self.APP_VERSION;
const FILES = ['./', 'index.html', 'app.css', 'manifest.webmanifest',
  'chess.js', 'data.js', 'endgame.js', 'version.js', 'ui.js', 'db.js', 'core.js', 'store.js', 'game.js', 'puzzles.js', 'eye.js', 'pgn.js', 'learn.js', 'chesscom.js', 'scan.js', 'review.js', 'backup.js', 'app.js',
  'stockfish.js', 'stockfish.wasm',
  'onest-latin.woff2', 'onest-latin-ext.woff2', 'onest-cyrillic.woff2', 'onest-symbols.woff2',
  'icon-192.png', 'icon-512.png', 'icon-maskable-512.png',
  'LICENSE', 'LICENSE-chess.js.txt', 'LICENSE-onest.txt'];

self.addEventListener('install', e => {
  // мимо кэшей по пути, чтобы в новую версию не попали старые файлы
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(`${f}?v=${self.APP_VERSION}`, { cache: 'reload' })))));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('trainer-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  // чужие адреса (chess.com) не трогаем совсем
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
self.addEventListener('message', e => { if (e.data === 'skip') self.skipWaiting(); });
