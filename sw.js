/* Apollo v4.0 — Cache-First Service Worker (Instant Offline Desk Boot) */
'use strict';

var CACHE_NAME = 'apollo-shell-v4.4';
var SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/tokens.css?v=4.0',
  './css/clocks.css?v=4.0',
  './css/studio.css?v=4.0',
  './js/01-config-gateway.js?v=4.0',
  './js/02-store-layout.js?v=4.0',
  './js/03-clocks.js?v=4.0',
  './js/04-singularity.js?v=4.0',
  './js/05-voice-stream.js?v=4.0',
  './js/06-widgets-cards.js?v=4.0',
  './js/07-studio-ui.js?v=4.0'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(SHELL_ASSETS).catch(function () {
        // Best-effort individual precache so one missing optional file never blocks install
        return Promise.all(
          SHELL_ASSETS.map(function (url) {
            return cache.add(url).catch(function () { return null; });
          })
        );
      });
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.map(function (key) {
          if (key.indexOf('apollo-shell-') === 0 && key !== CACHE_NAME) {
            return caches.delete(key);
          }
          return null;
        })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (!req || req.method !== 'GET') return;

  var url;
  try {
    url = new URL(req.url);
  } catch (e) {
    return;
  }

  // Cache same-origin app-shell requests and Google Fonts; never intercept Worker/Open-Meteo/Gemini APIs
  var isGoogleFonts = url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com';
  if (isGoogleFonts) {
    event.respondWith(
      caches.open(CACHE_NAME).then(function (cache) {
        return cache.match(req).then(function (cached) {
          if (cached) return cached;
          return fetch(req).then(function (networkRes) {
            if (networkRes && (networkRes.ok || networkRes.type === 'opaque')) {
              try { cache.put(req, networkRes.clone()); } catch (e) {}
            }
            return networkRes;
          }).catch(function () {
            return Response.error();
          });
        });
      })
    );
    return;
  }

  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf('/api/') !== -1) return;

  var isNavigation = req.mode === 'navigate' || url.pathname === '/' || /\/index\.html$/.test(url.pathname);
  var isShellCode = /\/(js|css)\//.test(url.pathname);
  if (isNavigation || isShellCode) {
    event.respondWith(
      caches.open(CACHE_NAME).then(function (cache) {
        return cache.match(req).then(function (cached) {
          var bgUpdate = fetch(req).then(function (networkRes) {
            if (networkRes && networkRes.ok && networkRes.type === 'basic') {
              try { cache.put(req, networkRes.clone()); } catch (e) {}
            }
            return networkRes;
          }).catch(function () { return null; });

          if (cached) {
            return cached;
          }
          return cache.match(url.pathname).then(function (pathCached) {
            if (pathCached) return pathCached;
            return bgUpdate.then(function (networkRes) {
              if (networkRes) return networkRes;
              if (isNavigation) return cache.match('./index.html') || cache.match('./');
              return Response.error();
            });
          });
        });
      })
    );
    return;
  }

  event.respondWith(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.match(req).then(function (cached) {
        if (cached) return cached;
        return cache.match(url.pathname).then(function (pathCached) {
          if (pathCached) return pathCached;
          return fetch(req).then(function (networkRes) {
            if (networkRes && networkRes.ok && networkRes.type === 'basic') {
              try { cache.put(req, networkRes.clone()); } catch (e) {}
            }
            return networkRes;
          }).catch(function () {
            if (req.mode === 'navigate') {
              return cache.match('./index.html') || cache.match('./');
            }
            return Response.error();
          });
        });
      });
    })
  );
});
