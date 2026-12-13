/* TaskPulse service worker: offline app shell.
   Bump VERSION whenever you change any app file so everyone gets the update. */
const VERSION = "v12";
const SHELL = `taskpulse-shell-${VERSION}`;
const FONTS = "taskpulse-fonts";

const ASSETS = [
  "./", "./index.html", "./manifest.json", "./favicon.ico",
  "./style.css", "./upgrade.css", "./extras.css", "./pwa.css", "./sound.css",
  "./store.js", "./app.js", "./upgrade.js", "./extras.js", "./pwa.js", "./focus-sound.js", "./voice-ken.js",
  "./mobile.css", "./mobile.js", "./polish-ui.css", "./polish-ui.js",
  // ─── NEW: reminder engine + its UI (must be precached so offline works) ───
  "./reminders.js", "./reminders-ui.js",
  "./icons/icon-192.png", "./icons/icon-512.png", "./icons/maskable-512.png",
  "./icons/apple-touch-icon.png", "./icons/favicon-32.png", "./icons/favicon-48.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    // One missing file must not break the whole install.
    await Promise.allSettled(ASSETS.map((url) => cache.add(new Request(url, { cache: "reload" }))));
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith("taskpulse-shell-") && n !== SHELL).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

async function pageResponse(request) {
  const cache = await caches.open(SHELL);
  try {
    const res = await Promise.race([
      fetch(request),
      new Promise((_, reject) => setTimeout(reject, 4000)),
    ]);
    if (res && res.ok) cache.put("./index.html", res.clone());
    return res;
  } catch {
    return (await cache.match("./index.html", { ignoreSearch: true }))
      || (await cache.match("./", { ignoreSearch: true }))
      || Response.error();
  }
}

async function staleWhileRevalidate(event, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(event.request, { ignoreSearch: cacheName === SHELL });
  const network = fetch(event.request)
    .then((res) => {
      if (res && (res.status === 200 || res.type === "opaque")) cache.put(event.request, res.clone());
      return res;
    })
    .catch(() => null);
  event.waitUntil(network);
  return hit || (await network) || Response.error();
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  // Audio streams use Range requests; let the network handle them directly so playback and looping never break.
  if (request.headers.has("range") || request.destination === "audio" || request.destination === "video" || /\.(mp3|ogg|wav|m4a)$/i.test(new URL(request.url).pathname)) return;
  const url = new URL(request.url);

  if (request.mode === "navigate") { event.respondWith(pageResponse(request)); return; }
  if (url.origin === self.location.origin) { event.respondWith(staleWhileRevalidate(event, SHELL)); return; }
  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    event.respondWith(staleWhileRevalidate(event, FONTS));
  }
});

/* ─────────────────────────────────────────────────────────────────────
   NEW: reminder notification click routing.
   Two paths:
     • App already open   → focus the tab, postMessage { type:"tp-reminder-click", taskId }
     • App closed          → open a fresh window with ?tp-reminder=<id>
                            (reminders.js reads the param on boot)
   ───────────────────────────────────────────────────────────────────── */
self.addEventListener("notificationclick", (event) => {
  const data = event.notification.data || {};
  const taskId = data.taskId || null;
  const baseUrl = data.url || "./";

  event.notification.close();

  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const scope = self.registration.scope;
    const existing = wins.find((c) => c.url.startsWith(scope) && "focus" in c);

    if (existing) {
      try { await existing.focus(); } catch { /* some browsers reject focus without a user gesture */ }
      if (taskId) {
        try { existing.postMessage({ type: "tp-reminder-click", taskId }); } catch { /* ignore */ }
      }
      return;
    }

    const targetUrl = taskId
      ? baseUrl + (baseUrl.includes("?") ? "&" : "?") + "tp-reminder=" + encodeURIComponent(taskId)
      : baseUrl;

    try {
      if (self.clients.openWindow) await self.clients.openWindow(targetUrl);
    } catch { /* iOS standalone sometimes blocks — nothing we can do */ }
  })());
});