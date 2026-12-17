// STUG service worker: keeps the app shell and every asset the user has seen
// on the device, so the app opens with no network at all.

const CACHE = 'stug-cache-v3'

// Filled in at build time (scripts/precache-assets.js) with the hashed JS/CSS
// bundle so the very first visit caches everything needed to reopen offline.
const BUILD_ASSETS = ["/assets/index-705Banpd.js","/assets/index-ikevrtlJ.css"]

const APP_SHELL = [
  '/',
  '/index.html',
  ...BUILD_ASSETS,
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/reels/r1.jpg',
  '/reels/r2.jpg',
  '/reels/r3.jpg',
  '/reels/r4.jpg',
  '/reels/r1.webm',
  '/reels/r2.webm',
  '/reels/r3.webm',
  '/reels/r4.webm'
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      await Promise.allSettled(APP_SHELL.map((url) => cache.add(new Request(url, { cache: 'reload' }))))
      await self.skipWaiting()
    })()
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      await Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))
      await self.clients.claim()
    })()
  )
})

async function cacheFirst(request) {
  const cache = await caches.open(CACHE)
  const cached = await cache.match(request)
  const network = fetch(request)
    .then((response) => {
      if (response && response.ok) cache.put(request, response.clone())
      return response
    })
    .catch(() => null)

  if (cached) return cached
  const fresh = await network
  if (fresh) return fresh
  return new Response('', { status: 504, statusText: 'Offline' })
}

async function shellFirst(request) {
  const cache = await caches.open(CACHE)
  try {
    const fresh = await fetch(request)
    if (fresh && fresh.ok) {
      cache.put('/index.html', fresh.clone())
      return fresh
    }
    throw new Error('bad response')
  } catch {
    const cached = (await cache.match('/index.html')) || (await cache.match('/'))
    if (cached) return cached
    return new Response('STUG is offline and no saved copy is on this phone yet.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain' }
    })
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  if (url.pathname.startsWith('/uploads/')) {
    // User-uploaded videos stay server-side; never grow the offline cache with them.
    event.respondWith(fetch(request).catch(() => new Response('', { status: 503, statusText: 'Offline' })))
    return
  }

  if (url.pathname.startsWith('/api/')) {
    event.respondWith(
      fetch(request).catch(
        () =>
          new Response(JSON.stringify({ offline: true }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' }
          })
      )
    )
    return
  }

  if (request.mode === 'navigate') {
    event.respondWith(shellFirst(request))
    return
  }

  event.respondWith(cacheFirst(request))
})
