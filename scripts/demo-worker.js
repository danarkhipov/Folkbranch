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
    // What the page waits for goes first: the file the background copy is fetching is dropped (it is small, and asked for
    // again afterwards), and the next waits until the page has what it asked for.
    asked++
    for (const stop of stops) stop.abort()
    try {
      const response = await fetch(request).catch(async () => { await pause(600); return fetch(request) })
      // Never cache redirects or a document with a query. The offline copy comes from the clean URL.
      if (!navigation) await save(cache, path, response.clone()).catch(() => {})
      return response
    } finally {
      asked--
      // A window arrives as a chain of files, each asking for the next: the copy waits out the gaps between them.
      until = Math.max(until, Date.now() + 1500)
    }
  })())
})

// Files the page is waiting for now, until when the visitor's own taps and keys put the copy on hold, and the background
// requests on their way.
let asked = 0, until = 0
const stops = new Set()
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
async function quiet() {
  while (asked > 0 || Date.now() < until) await pause(250)
}

async function download(lang, report) {
  const cache = await caches.open(name)
  const paths = Object.keys(assets).filter(path => {
    if (path.includes('/seed/')) return path.startsWith('/browser-demo/seed/' + lang + '/')
    const locale = /^\/browser-demo\/([a-z]{2}(?:-[A-Z]{2})?)-[A-Z0-9]{8}\.js$/.exec(path)
    return !locale || locale[1] === lang || locale[1] === 'en'
  })
  const remaining = new Set(paths)
  for (const key of await cache.keys()) remaining.delete(new URL(key.url).pathname)
  // What the page itself has already downloaded comes out of the browser's own cache, not down the line a second time.
  // (`only-if-cached` never goes to the network; `save` checks every file against the build.)
  const held = [...remaining]
  for (let i = 0; i < held.length; i += 16) {
    await Promise.all(held.slice(i, i + 16).map(async path => {
      for (const url of [path + '?v=' + assets[path].slice(0, 12), path]) {
        try {
          await save(cache, path, await fetch(url, { cache: 'only-if-cached', mode: 'same-origin', credentials: 'omit' }))
          remaining.delete(path)
          return
        } catch { /* not there */ }
      }
    }))
  }
  const jobs = []
  const job = (key, run) => jobs.push({ tier: tiers[key] || 1, bytes: sizes[key] || 1, run })
  if (typeof DecompressionStream !== 'undefined') {
    for (const [url, entries] of Object.entries(packs)) {
      if (!entries.some(([path]) => remaining.has(path))) continue
      const wanted = new Set(entries.filter(([path]) => remaining.delete(path)).map(([path]) => path))
      job(url, async signal => {
        const response = await get(url, signal)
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
  for (const path of remaining) job(path, async signal => save(cache, path, await get(path, signal)))
  // In the order of use: what the first windows need, then the rest. Two at a time while that first part is on its way,
  // one after it, so the rest never takes much of the line.
  jobs.sort((a, b) => a.tier - b.tier)
  const total = jobs.reduce((sum, j) => sum + j.bytes, 0)
  let first = jobs.filter(j => j.tier === 1).length, done = 0
  const tell = () => report({ done, total, core: first === 0 })
  tell()
  let next = 0
  async function run(helper) {
    while (next < jobs.length) {
      if (helper && jobs[next].tier > 1) return
      const current = jobs[next++]
      await quiet()
      const stop = new AbortController()
      stops.add(stop)
      try { await current.run(stop.signal) }
      catch (error) {
        if (!stop.signal.aborted) throw error
        // Dropped for the page's sake: it goes back to the front of the queue.
        jobs.splice(next, 0, current)
        continue
      } finally { stops.delete(stop) }
      done += current.bytes
      if (current.tier === 1) first--
      tell()
    }
  }
  try { await Promise.all([run(false), run(true)]) } finally { next = jobs.length }
}

const packs = /*PACKS*/{}
const tiers = /*TIERS*/{}
const sizes = /*SIZES*/{}
const types = { js: 'text/javascript', css: 'text/css', json: 'application/json', woff: 'font/woff',
  woff2: 'font/woff2', jpg: 'image/jpeg', webp: 'image/webp', png: 'image/png' }

async function get(path, signal) {
  const response = await fetch(path, { credentials: 'omit', priority: 'low', signal })
  if (response.status !== 200 || response.redirected) throw Error('Unavailable asset')
  return response
}

// Several tabs can share one download for the same language; each hears how far it is.
const pending = new Map()
self.addEventListener('message', event => {
  if (event.origin !== location.origin) return
  // The visitor is doing something: the copy waits a moment so the answer to it has the line.
  if (event.data === 'busy') { until = Date.now() + 2500; return }
  const port = event.ports[0], lang = event.data
  if (!port || !['ru', 'en', 'ca', 'es', 'uk', 'de', 'fr', 'it', 'pt-BR', 'pl'].includes(lang)) return
  let shared = pending.get(lang)
  if (!shared) {
    shared = { ports: new Set(), last: null }
    pending.set(lang, shared)
    shared.work = download(lang, progress => { shared.last = progress; for (const p of shared.ports) p.postMessage(progress) }).finally(() => pending.delete(lang))
  }
  shared.ports.add(port)
  if (shared.last) port.postMessage(shared.last)
  event.waitUntil(shared.work.then(() => port.postMessage('ready'), () => port.postMessage('retry')))
})
