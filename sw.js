// ==========================================================
// KIZA v13.0.5 — PWA SERVICE WORKER (SAFE STATIC CACHE)
// Caches core UI assets + logo.jpg; never returns HTML for CSS/JS/images
// ==========================================================
const KIZA_CACHE_NAME = "kiza-static-v13-0-5";
const KIZA_CORE_ASSETS = [
    "./",
    "./index.html",
    "./style.css",
    "./auth.js",
    "./studio.js",
    "./app.js",
    "./manifest.json",
    "./logo.jpg"
];

self.addEventListener("install", (event) => {
    self.skipWaiting();
    event.waitUntil(
        caches.open(KIZA_CACHE_NAME)
            .then((cache) => cache.addAll(KIZA_CORE_ASSETS).catch(() => {}))
    );
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(
                keys
                    .filter((k) => k.startsWith("kiza-static-") && k !== KIZA_CACHE_NAME)
                    .map((k) => caches.delete(k))
            ))
            .then(() => self.clients.claim())
    );
});

self.addEventListener("message", (event) => {
    if (event.data && event.data.type === "SKIP_WAITING") {
        self.skipWaiting();
    }
});

self.addEventListener("fetch", (event) => {
    const req = event.request;
    if (req.method !== "GET") return;

    const url = new URL(req.url);
    if (
        url.origin !== self.location.origin ||
        url.pathname.startsWith("/api/") ||
        url.pathname.endsWith("/health")
    ) {
        return;
    }

    event.respondWith(
        fetch(req)
            .then((networkRes) => {
                if (networkRes && networkRes.status === 200) {
                    const clone = networkRes.clone();
                    caches.open(KIZA_CACHE_NAME)
                        .then((cache) => cache.put(req, clone))
                        .catch(() => {});
                }
                return networkRes;
            })
            .catch(() =>
                caches.match(req, { ignoreSearch: true }).then((cached) => {
                    if (cached) return cached;
                    if (req.mode === "navigate") return caches.match("./index.html");
                    return new Response("", { status: 503, statusText: "Offline" });
                })
            )
    );
});
