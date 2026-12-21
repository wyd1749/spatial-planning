/* Spatial Planning service worker.
 *
 * SAFETY RULE: this app shows personal details and staff-only records, so the worker NEVER stores API
 * responses or pages behind a login. It only keeps the app's own static files (scripts, styles, fonts,
 * images) and an offline page. All data always comes live from the server.
 *
 * Change VERSION to force every device to drop its old stored files.
 */
const VERSION = "sp-v1"
const STATIC = `${VERSION}-static`
const OFFLINE = "/offline.html"
const PRECACHE = [OFFLINE, "/pwa/icon-192.png", "/pwa/icon-512.png"]

self.addEventListener("install", event => {
  event.waitUntil(caches.open(STATIC).then(c => c.addAll(PRECACHE)).then(() => self.skipWaiting()))
})

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith("sp-") && k !== STATIC).map(k => caches.delete(k)))).then(() => self.clients.claim())
  )
})

// Only these same-origin GET requests may be stored: hashed Next.js build files, our icons, fonts and logos.
const storable = url =>
  url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/pwa/") || url.pathname.startsWith("/fonts/") ||
  /\.(?:png|jpg|jpeg|svg|webp|ico|woff2?)$/i.test(url.pathname)

// Never store a response the server marked as private or not for caching.
const cacheable = res => res && res.ok && res.type === "basic" && !/no-store|private/i.test(res.headers.get("cache-control") || "")

self.addEventListener("fetch", event => {
  const req = event.request
  if (req.method !== "GET") return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/logout") || req.headers.has("range")) return // live data only

  // Pages: always from the network. If there is no connection, show the offline page. Pages are never stored.
  if (req.mode === "navigate") {
    event.respondWith(fetch(req).catch(() => caches.match(OFFLINE)))
    return
  }

  if (!storable(url)) return // anything else goes straight to the network

  // Static files: serve the stored copy at once, and refresh it quietly in the background.
  event.respondWith(
    caches.open(STATIC).then(async cache => {
      const hit = await cache.match(req)
      const fresh = fetch(req).then(res => { if (cacheable(res)) cache.put(req, res.clone()); return res }).catch(() => hit)
      return hit || fresh
    })
  )
})
