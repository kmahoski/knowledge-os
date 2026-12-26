const prefix = 'knowledge-os-shell-'
const current = prefix + version
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(current).then((cache) => cache.addAll(assets)))
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith(prefix) && key !== current) await caches.delete(key)
      }
      await self.clients.claim()
    })(),
  )
})
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (
    event.request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    !assets.includes(url.pathname + url.search) ||
    (url.pathname === '/' && event.request.mode !== 'navigate')
  )
    return
  event.respondWith(
    caches
      .open(current)
      .then(async (cache) => (await cache.match(event.request)) ?? fetch(event.request)),
  )
})
