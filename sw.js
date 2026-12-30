/* Apollo v4.6.0 — Network-First Service Worker */
'use strict';

var CACHE_NAME = 'apollo-shell-v4.6.0';
var SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/tokens.css?v=4.6.0',
  './css/clocks.css?v=4.6.0',
  './css/studio.css?v=4.6.0',
  './js/01-config-gateway.js?v=4.6.0',
  './js/02-store-layout.js?v=4.6.0',
  './js/03-clocks.js?v=4.6.0',
  './js/04-singularity.js?v=4.6.0',
  './js/05-voice-stream.js?v=4.6.0',
  './js/06-widgets-cards.js?v=4.6.0',
  './js/07-studio-ui.js?v=4.6.0'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return Promise.all(
        SHELL_ASSETS.map(function (url) {
          return fetch(new Request(url, { cache: 'reload' })).then(function (res) {
            if (res && res.ok) return cache.put(url, res);
            return null;
          }).catch(function () { return null; });
        })
      );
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
          if (key !== CACHE_NAME) {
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

  // Ignore cross-origin requests (never intercept or cache API calls)
  if (url.origin !== self.location.origin) return;

  // Network-First with Cache Fallback for same-origin app-shell requests
  event.respondWith(
    fetch(req).then(function (res) {
      if (res && res.ok && res.type === 'basic') {
        var resClone = res.clone();
        caches.open(CACHE_NAME).then(function (cache) {
          cache.put(req, resClone);
        }).catch(function () {});
      }
      return res;
    }).catch(function () {
      return caches.match(req);
    })
  );
});
