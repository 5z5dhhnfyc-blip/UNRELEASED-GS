// Lets the app open without a connection. Newest files win whenever the phone is online.
const CACHE = 'unreleased-gs'
const SHELL = ['./', 'index.html', 'app.js', 'mobile.css', 'manifest.webmanifest',
  'apple-touch-icon.png', 'icon-192.png', 'icon-512.png']

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()))
})
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', event => {
  const { request } = event
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return
  event.respondWith((async () => {
    const cache = await caches.open(CACHE)
    try {
      const response = await fetch(request, { cache: 'no-cache' })
      if (response.ok) await cache.put(request, response.clone())
      return response
    } catch (error) {
      const saved = await cache.match(request, { ignoreSearch: true })
      if (saved) return saved
      throw error
    }
  })())
})
