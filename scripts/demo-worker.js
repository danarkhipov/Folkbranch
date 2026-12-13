// Generated only for the standalone public demo. Cache keys come from the build,
// never from a user's URL, archive, account, request headers or API response.
const assets = /*ASSETS*/{}
const prefix = 'folkbranch-static-demo-'
const name = prefix + 'BUILD_ID'
const root = '/browser-demo/index.html'
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith(prefix) && key !== name) await caches.delete(key)
  await self.clients.claim()
})()))

async function save(cache, path, response) {
  if (!response.ok || response.redirected || response.status !== 200) throw Error('Unavailable asset')
  const hash = await crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer())
  if (Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('') !== assets[path]) throw Error('Build changed')
  await cache.put(path, response)
}

self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== location.origin || request.headers.has('range')) return
  const navigation = request.mode === 'navigate' && ['/', '/start', '/browser-demo/', root].includes(url.pathname)
  if (navigation && (url.pathname === '/' || url.pathname === '/start')) {
    url.pathname = '/browser-demo/'
    event.respondWith(Response.redirect(url.href))
    return
  }
  const path = navigation ? root : url.pathname
  if (!Object.hasOwn(assets, path)) return
  if (!navigation && url.search && url.search !== '?v=' + assets[path].slice(0, 12)) return
  event.respondWith((async () => {
    const cache = await caches.open(name).catch(() => null)
    if (!cache) return fetch(request)
    const hit = await cache.match(path)
    if (hit) return hit
    const response = await fetch(request)
    // Never cache redirects or a document with a query. The offline copy comes from the clean URL.
    if (!navigation) await save(cache, path, response.clone()).catch(() => {})
    return response
  })())
})

async function download(lang, port) {
  const cache = await caches.open(name)
  const paths = Object.keys(assets).filter(path => {
    if (path.includes('/seed/')) return path.startsWith('/browser-demo/seed/' + lang + '/')
    const locale = /^\/browser-demo\/([a-z]{2}(?:-[A-Z]{2})?)-[A-Z0-9]{8}\.js$/.exec(path)
    return !locale || locale[1] === lang || locale[1] === 'en'
  })
  const total = paths.length
  let done = 0
  async function next() {
    while (paths.length) {
      const path = paths.pop()
      if (!(await cache.match(path))) {
        let response = await fetch(path, { credentials: 'omit', cache: 'no-cache' })
        for (let i = 0; response.status === 429 && i < 4; i++) {
          await new Promise(resolve => setTimeout(resolve, 1000 * (i + 1)))
          response = await fetch(path, { credentials: 'omit' })
        }
        await save(cache, path, response)
      }
      if (++done % 20 === 0) port.postMessage(Math.floor(100 * done / total))
    }
  }
  try { await Promise.all([next(), next(), next()]) } finally { paths.length = 0 }
}
self.addEventListener('message', event => {
  const port = event.ports[0]
  if (!port || !['ru', 'en', 'ca', 'es'].includes(event.data)) return
  event.waitUntil(download(event.data, port).then(() => port.postMessage('ready'), () => port.postMessage('retry')))
})
