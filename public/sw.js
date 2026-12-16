// Catatin Lightweight PWA Service Worker (Android Instant Repeat-Open)
// - Cache-First for immutable Next.js hashed static chunks & PWA icons
// - Network-First fallback for safe GET HTML routes
// - Strictly bypasses /api/, /auth/, /vault, and POST /share-target

const CACHE_NAME = "catatin-static-v2";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Never cache dynamic API, auth callbacks, or Zero-Knowledge Password Vault
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/auth/") ||
    url.pathname.startsWith("/vault")
  ) {
    return;
  }

  // Immutable static assets (/_next/static/* and /icons/*): Cache-First for instant Android opens
  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/")
  ) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(event.request).then((cached) => {
          if (cached) return cached;
          return fetch(event.request).then((res) => {
            if (res && res.status === 200) {
              cache.put(event.request, res.clone());
            }
            return res;
          });
        })
      )
    );
    return;
  }

  // Safe HTML / manifest navigations: Network-First with cache fallback
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res && res.status === 200 && res.type === "basic") {
          const clone = res.clone();
          caches
            .open(CACHE_NAME)
            .then((cache) => cache.put(event.request, clone))
            .catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});
