const CACHE_NAME = "last-bench-cache-v2";
const SHELL_URLS = ["/", "/index.html", "/favicon.svg", "/manifest.webmanifest"];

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

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          void caches.open(CACHE_NAME).then((cache) => cache.put("/", copy));
          return res;
        })
        .catch(async () => (await caches.match("/")) || (await caches.match("/index.html"))),
    );
    return;
  }

  event.respondWith(
    caches.match(url.pathname).then(async (cached) => {
      if (cached) return cached;
      try {
        const res = await fetch(req);
        if (res.ok) {
          const copy = res.clone();
          void caches.open(CACHE_NAME).then((cache) => cache.put(url.pathname, copy));
        }
        return res;
      } catch {
        return (await caches.match(req)) || Response.error();
      }
    }),
  );
});
