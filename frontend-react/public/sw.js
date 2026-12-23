// CiberCosmos IA — Service Worker leve para instalação PWA (sem cache preso de API!)
const CACHE_NAME = "cibercosmos-pwa-v1";
const STATIC_ASSETS = [
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/apple-touch-icon.png",
  "/manifest.webmanifest",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

// Network-first: garante dados e deploy sempre atualizados, usando cache apenas se offline
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Nunca interceptar chamadas de API nem mídia de streaming
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/media/")) {
    return;
  }
  event.respondWith(
    fetch(req).catch(() => caches.match(req))
  );
});
