const STATIC_CACHE = "parikshapro-static-v5";
const RUNTIME_CACHE = "parikshapro-runtime-v5";
const MAX_RUNTIME_ENTRIES = 90;

const PRECACHE_ASSETS = [
  "/~offline",
  "/icon-192.png",
  "/icon-512.png",
  "/parikshapro-logo.jpg",
];

self.addEventListener("install", (event) => {
  // NEVER precache /vendor/opencv-*.js, /api/*, or personalized HTML pages on install
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_ASSETS.map((asset) => cache.add(new Request(asset, { cache: "reload" })))
        )
      )
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== STATIC_CACHE && k !== RUNTIME_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

async function trimCache(cacheName, maxItems) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length <= maxItems) return;
  const excess = keys.length - maxItems;
  for (let i = 0; i < excess; i++) {
    await cache.delete(keys[i]);
  }
}

function isNetworkOnlyPath(url) {
  const p = url.pathname;
  return (
    p.startsWith("/api/") ||
    p.startsWith("/_next/webpack-hmr") ||
    p.startsWith("/owner-console") ||
    p.startsWith("/admin") ||
    url.hostname.includes("firestore.googleapis.com") ||
    url.hostname.includes("identitytoolkit.googleapis.com") ||
    url.hostname.includes("securetoken.googleapis.com")
  );
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  if (isNetworkOnlyPath(url)) {
    return;
  }

  // HTML page navigations: strictly Network-First with /~offline fallback
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).catch(async () => {
        const offlinePage = await caches.match("/~offline");
        return (
          offlinePage ||
          new Response(
            "<html><body><h2>You are offline</h2><p>Open a downloaded exam from ParikshaPro.</p></body></html>",
            { headers: { "Content-Type": "text/html; charset=utf-8" } }
          )
        );
      })
    );
    return;
  }

  // Lazy runtime cache for OpenCV WASM ONLY when /omr-scan fetches it
  if (url.pathname.startsWith("/vendor/opencv-")) {
    event.respondWith(
      caches.open(RUNTIME_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        const fresh = await fetch(req);
        if (fresh && fresh.ok) {
          await cache.put(req, fresh.clone());
          void trimCache(RUNTIME_CACHE, MAX_RUNTIME_ENTRIES);
        }
        return fresh;
      })
    );
    return;
  }

  // Static Next assets, fonts, icons, manifest: Stale-While-Revalidate
  const isStaticAsset =
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icon-") ||
    url.pathname === "/parikshapro-logo.jpg" ||
    url.pathname === "/parikshapro-logo.png" ||
    url.pathname === "/manifest.webmanifest" ||
    url.pathname === "/manifest.json" ||
    /\.(?:woff2?|css|js|png|jpg|svg|webp)$/i.test(url.pathname);

  if (isStaticAsset) {
    event.respondWith(
      caches.open(RUNTIME_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        const networkPromise = fetch(req)
          .then(async (res) => {
            if (res && res.ok) {
              await cache.put(req, res.clone());
              void trimCache(RUNTIME_CACHE, MAX_RUNTIME_ENTRIES);
            }
            return res;
          })
          .catch(() => cached);

        return cached || (await networkPromise);
      })
    );
  }
});
