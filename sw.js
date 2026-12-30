const CACHE = "hms-v13";
const ASSETS = ["./", "./index.html", "./manifest.webmanifest",
  "./css/styles.css", "./js/lang.js", "./js/core.js", "./js/drive.js", "./js/calendar.js", "./js/sky.js", "./js/app.js", "./js/wake.js", "./js/bgm.js", "./js/navi.js", "./js/ui.js",
  "./assets/icons/icon-192.png", "./assets/icons/icon-512.png",
  "./assets/images/clouds.jpg", "./assets/images/clouds-fg.png", 
  "./assets/audio/file_select.mid"];
  
self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || !e.request.url.startsWith(self.location.origin)) return;

  e.respondWith(
    fetch(e.request, { cache: "no-cache" })
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});


