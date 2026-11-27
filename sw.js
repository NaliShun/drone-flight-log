const CACHE_NAME = 'drone-app-v2';

const APP_SHELL = [
  './',
  './index.html',
  './css/style.css',
  './js/api.js',
  './js/app.js',
  './js/firebase-config.js',
  './js/firebase-init.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

const CDN_SHELL = [
  'https://www.gstatic.com/firebasejs/12.17.1/firebase-app-compat.js',
  'https://www.gstatic.com/firebasejs/12.17.1/firebase-auth-compat.js',
  'https://www.gstatic.com/firebasejs/12.17.1/firebase-firestore-compat.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all([
        ...APP_SHELL.map((url) => cache.add(url).catch(() => {})),
        ...CDN_SHELL.map((url) => cache.add(new Request(url, { mode: 'no-cors' })).catch(() => {})),
      ])
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

// アプリ本体(自ドメイン)とFirebase SDKだけをキャッシュ対象にする。
// Firestore/認証APIへの通信は素通しし、Firestore自身のオフライン機能に任せる。
function isCacheable(url) {
  if (url.origin === self.location.origin) return true;
  return CDN_SHELL.includes(url.href);
}

// 電波が弱い現場で待たされすぎないよう、この時間で応答がなければキャッシュを使う
const NETWORK_TIMEOUT_MS = 4000;

// ネットワーク優先: 常に最新版を取りに行き、オフライン・低速時だけキャッシュで代用する
// (以前の「キャッシュ優先」だと、更新後も最初の1回は古い版が表示されてしまっていた)
function networkFirst(request) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (response) => {
      if (!settled && response) {
        settled = true;
        resolve(response);
      }
    };
    const timer = setTimeout(() => caches.match(request).then(finish), NETWORK_TIMEOUT_MS);
    fetch(request)
      .then((response) => {
        clearTimeout(timer);
        if (response && (response.ok || response.type === 'opaque')) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        finish(response);
      })
      .catch(() => {
        clearTimeout(timer);
        caches.match(request).then((cached) => finish(cached || Response.error()));
      });
  });
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (!isCacheable(url)) return;
  event.respondWith(networkFirst(event.request));
});
