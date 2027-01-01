// Service worker tối giản cho Hàn Phong AI:
// - Request điều hướng (mở app): mạng trước, lỗi thì dùng index.html đã cache.
//   CHỈ trang app shell ('/' hoặc '/index.html') mới được ghi vào cache —
//   trang Tết (/tet/index.html) chạy trong iframe không bị ghi đè app shell.
// - File build có hash (/assets/…): cache-first — không bao giờ stale.
// - Cache version hoá, bản cũ tự xoá khi activate.
const CACHE = 'hp-photo-pwa-v2';
const CORE = ['./', './index.html', './manifest.webmanifest', './favicon.ico', './apple-touch-icon.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => Promise.allSettled(CORE.map((entry) => cache.add(entry))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Điều hướng SPA: thử mạng trước để nhận bản deploy mới, mất mạng mới cache.
  if (request.mode === 'navigate') {
    const isAppShell = url.pathname === '/' || url.pathname === '/index.html';
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (isAppShell) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put('./index.html', copy)).catch(() => undefined);
          }
          return response;
        })
        .catch(() => caches.match('./index.html').then((hit) => hit || Response.error())),
    );
    return;
  }

  // Assets có hash trong tên → cache-first.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request).then((hit) => hit || fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => undefined);
        }
        return response;
      })),
    );
  }
});
