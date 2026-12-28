/* نظام المطاعم والعيادات - service worker
   سياسة الكاش:
   - صفحة HTML وملف الاعدادات cloud-config.js: شبكة بس، مفيش كاش خالص.
     اي مطعم بياخد اخر نسخة من النظام اول ما يفتح.
   - الايقونات والملفات الثابتة: كاش مع تحديث في الخلفية. */

var CACHE = 'fursan-static-v9';
var STATIC = [
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'apple-touch-icon.png',
  'crest-header.webp',
  'manifest.webmanifest'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE)
      .then(function (c) { return c.addAll(STATIC); })
      .catch(function () {})
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        if (k !== CACHE) return caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

function isStaticAsset(path) {
  return /\.(png|jpe?g|webp|gif|svg|ico|webmanifest|woff2?|ttf)$/i.test(path);
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;

  var url;
  try { url = new URL(req.url); } catch (err) { return; }

  /* خطوط جوجل واي حاجة بره الموقع: سيبها للشبكة */
  if (url.origin !== self.location.origin) return;

  var path = url.pathname;

  /* الصفحة وال HTML والاعدادات وال service worker نفسه: شبكة بس */
  if (req.mode === 'navigate' ||
      path.charAt(path.length - 1) === '/' ||
      /\.html?$/i.test(path) ||
      /cloud-config\.js$/i.test(path) ||
      /sw\.js$/i.test(path)) {
    return;
  }

  if (isStaticAsset(path)) {
    e.respondWith(
      caches.open(CACHE).then(function (cache) {
        return cache.match(req).then(function (hit) {
          var net = fetch(req).then(function (res) {
            if (res && res.ok) cache.put(req, res.clone());
            return res;
          }).catch(function () { return null; });
          if (hit) { net; return hit; }
          return net.then(function (res) {
            return res || new Response('', { status: 504, statusText: 'offline' });
          });
        });
      })
    );
  }
});
