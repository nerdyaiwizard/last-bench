const CACHE_NAME = "last-bench-cache-v3";
const SHELL_URLS = ["/", "/index.html", "/favicon.svg", "/manifest.webmanifest", "/icon-192.png", "/apple-touch-icon.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.addAll(SHELL_URLS);
      const htmlRes = await cache.match("/index.html");
      if (htmlRes) {
        const html = await htmlRes.text();
        const assetUrls = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
        for (const assetUrl of assetUrls) {
          await cache.add(assetUrl);
        }
      }
      await self.skipWaiting();
    }),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

const MUTABLE_PATHS = new Set(["/index.html", "/manifest.webmanifest", "/favicon.svg", "/privacy.html", "/support.html"]);

function isCacheable(res) {
  return Boolean(res && res.status === 200 && res.type === "basic");
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === "/sw.js") return;

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (isCacheable(res)) {
            const c1 = res.clone();
            const c2 = res.clone();
            event.waitUntil(
              caches.open(CACHE_NAME).then((cache) => Promise.all([cache.put("/", c1), cache.put("/index.html", c2)])),
            );
          }
          return res;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          return (await cache.match("/")) || (await cache.match("/index.html")) || Response.error();
        }),
    );
    return;
  }

  if (MUTABLE_PATHS.has(url.pathname)) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (isCacheable(res)) {
            const copy = res.clone();
            event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(url.pathname, copy)));
          }
          return res;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          return (await cache.match(url.pathname)) || Response.error();
        }),
    );
    return;
  }

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(url.pathname);
      if (cached) return cached;
      try {
        const res = await fetch(req);
        if (isCacheable(res)) {
          const copy = res.clone();
          event.waitUntil(cache.put(url.pathname, copy));
        }
        return res;
      } catch {
        return (await cache.match(req)) || Response.error();
      }
    }),
  );
});
