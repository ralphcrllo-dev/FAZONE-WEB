const CACHE_VERSION = "fazone-app-v1";
const PRECACHE_URLS = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/favicon.svg",
  "/favicon-32x32.png",
  "/icon-192.png",
  "/icon-512.png",
  "/apple-touch-icon.png",
  "/assets/fa-zone-mark.png",
  "/assets/fa-zone-logo.jpg",
  "/assets/photos/basketball-action.jpg",
  "/assets/photos/coach-flight-albiso.jpg",
  "/assets/photos/coach-ralph-carillo.jpg",
  "/assets/photos/coach-chen-mendoza.jpg",
  "/assets/photos/court.jpg",
  "/assets/photos/jump-analyzer-court.jpg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then(async (cache) => {
      await Promise.all(
        PRECACHE_URLS.map((url) =>
          cache.add(url).catch(() => {
            // Skip individual optional paths if absent in dev mode
          })
        )
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("fazone-app-") && k !== CACHE_VERSION)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname === "/sw.js") return;

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req, { cache: "no-cache" })
        .then((resp) => {
          if (resp && resp.status === 200) {
            const copy1 = resp.clone();
            const copy2 = resp.clone();
            caches
              .open(CACHE_VERSION)
              .then((c) => Promise.all([c.put("/index.html", copy1), c.put("/", copy2)]))
              .catch(() => {});
          }
          return resp;
        })
        .catch(async () => {
          const cached = (await caches.match("/index.html")) || (await caches.match("/"));
          return (
            cached ||
            new Response("FA Zone offline shell unavailable. Reconnect once to initialize cache.", {
              status: 503,
              headers: { "Content-Type": "text/plain; charset=utf-8" },
            })
          );
        })
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) {
        // Stale-while-revalidate quietly in background when online
        fetch(req)
          .then((fresh) => {
            if (fresh && fresh.status === 200 && fresh.type === "basic") {
              caches.open(CACHE_VERSION).then((c) => c.put(req, fresh.clone())).catch(() => {});
            }
          })
          .catch(() => {});
        return cached;
      }

      return fetch(req)
        .then((resp) => {
          if (resp && resp.status === 200 && resp.type === "basic") {
            const copy = resp.clone();
            caches.open(CACHE_VERSION).then((c) => c.put(req, copy)).catch(() => {});
          }
          return resp;
        })
        .catch(() => new Response("", { status: 504 }));
    })
  );
});
