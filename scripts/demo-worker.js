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

async function download(lang) {
  const cache = await caches.open(name)
  const paths = Object.keys(assets).filter(path => {
    if (path.includes('/seed/')) return path.startsWith('/browser-demo/seed/' + lang + '/')
    const locale = /^\/browser-demo\/([a-z]{2}(?:-[A-Z]{2})?)-[A-Z0-9]{8}\.js$/.exec(path)
    return !locale || locale[1] === lang || locale[1] === 'en'
  })
  const remaining = new Set(paths)
  for (const key of await cache.keys()) remaining.delete(new URL(key.url).pathname)
  const jobs = []
  if (typeof DecompressionStream !== 'undefined') {
    for (const [url, entries] of Object.entries(packs)) {
      if (!entries.some(([path]) => remaining.has(path))) continue
      const wanted = new Set(entries.filter(([path]) => remaining.delete(path)).map(([path]) => path))
      jobs.push(async () => {
        const response = await get(url)
        const stream = response.body.pipeThrough(new DecompressionStream('gzip'))
        const data = await new Response(stream).arrayBuffer()
        let offset = 0
        for (const [path, length] of entries) {
          if (wanted.has(path)) {
            const type = types[path.split('.').pop()]
            await save(cache, path, new Response(data.slice(offset, offset + length), { headers: { 'Content-Type': type } }))
          }
          offset += length
        }
      })
    }
  }
  for (const path of remaining) jobs.push(async () => save(cache, path, await get(path)))
  async function next() {
    while (jobs.length) await jobs.pop()()
  }
  try { await Promise.all([next(), next()]) } finally { jobs.length = 0 }
}

const packs = /*PACKS*/{}
const types = { js: 'text/javascript', css: 'text/css', json: 'application/json', woff: 'font/woff',
  woff2: 'font/woff2', jpg: 'image/jpeg', webp: 'image/webp', png: 'image/png' }

async function get(path) {
  const response = await fetch(path, { credentials: 'omit', priority: 'low' })
  if (response.status !== 200 || response.redirected) throw Error('Unavailable asset')
  return response
}

// Several tabs can share one download for the same language.
const pending = new Map()
self.addEventListener('message', event => {
  if (event.origin !== location.origin) return
  const port = event.ports[0], lang = event.data
  if (!port || !['ru', 'en', 'ca', 'es'].includes(lang)) return
  if (!pending.has(lang)) pending.set(lang, download(lang).finally(() => pending.delete(lang)))
  event.waitUntil(pending.get(lang).then(() => port.postMessage('ready'), () => port.postMessage('retry')))
})
