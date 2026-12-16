/* 말씀잇다 worditda service worker.
   Purpose: make the app installable (Galaxy Chrome / Samsung Internet fire
   beforeinstallprompt only when a service worker with a fetch handler is
   registered) and let it open offline.
   Strategy: NETWORK-FIRST, always. The cache is only an offline fallback,
   so a fresh deploy is never masked by a stale cached copy. Bump
   CACHE_NAME when this file's caching rules change; old caches are
   deleted on activate. */
"use strict";

var CACHE_NAME = "worditda-v1";
var CACHEABLE_EXT = /\.(?:html|js|css|png|webmanifest)$/i;

self.addEventListener("install", function (event) {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (names) {
      return Promise.all(
        names.map(function (name) {
          return name === CACHE_NAME ? null : caches.delete(name);
        })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

function isCacheable(request, url) {
  if (request.method !== "GET") return false;
  if (url.origin !== self.location.origin) return false;
  if (request.headers.has("range")) return false; // media streaming: never intercept
  if (request.destination === "audio" || request.destination === "video") return false;
  if (/\/sw\.js$/i.test(url.pathname)) return false;
  if (request.mode === "navigate") return true;
  if (url.pathname.endsWith("/")) return true;
  return CACHEABLE_EXT.test(url.pathname);
}

self.addEventListener("fetch", function (event) {
  var request = event.request;
  var url;
  try { url = new URL(request.url); } catch (e) { return; }
  if (!isCacheable(request, url)) return; // browser default: straight to network

  event.respondWith(
    // Network first, revalidating instead of trusting the HTTP cache, so
    // index.html and the JS/CSS are always the latest deployed version.
    fetch(request, { cache: "no-cache" }).then(function (response) {
      if (response && response.status === 200) {
        var copy = response.clone();
        caches.open(CACHE_NAME).then(function (cache) {
          return cache.put(request, copy);
        }).catch(function () { /* quota etc.: offline copy is best-effort */ });
      }
      return response;
    }).catch(function () {
      // Offline only: fall back to the last successfully fetched copy.
      return caches.match(request, { ignoreSearch: request.mode === "navigate" })
        .then(function (cached) {
          if (cached) return cached;
          if (request.mode === "navigate") {
            return caches.match("index.html", { ignoreSearch: true })
              .then(function (shell) {
                return shell || caches.match(self.registration.scope, { ignoreSearch: true });
              });
          }
          return Response.error();
        });
    })
  );
});
