// ==========================================================
// KIZA v13.0.0 — EMERALD EDITION PWA SERVICE WORKER
// Caches static UI assets for instant loads; bypasses live API/Auth traffic
// ==========================================================
const KIZA_CACHE_NAME = "kiza-static-v13-0-2";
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
        caches.keys().then((keys) =>
            Promise.all(
                keys
                    .filter((k) => k.startsWith("kiza-static-") && k !== KIZA_CACHE_NAME)
                    .map((k) => caches.delete(k))
            )
        ).then(() => self.clients.claim())
    );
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

    // Network-first with static cache fallback for near-instant opens on flaky networks
    event.respondWith(
        fetch(req)
            .then((networkRes) => {
                if (networkRes && networkRes.status === 200) {
                    const copy = networkRes.clone();
                    caches.open(KIZA_CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
                }
                return networkRes;
            })
            .catch(() => caches.match(req).then((cached) => cached || caches.match("./index.html")))
    );
});
