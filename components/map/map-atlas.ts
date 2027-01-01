// The base map: Natural Earth land, lakes, rivers and borders shipped with the app (public/atlas, built by
// scripts/build-atlas.mjs), drawn on our own canvas, and the names of countries and cities placed where they fit.
// No tiles and nothing asked of any other server, so no consent is needed.
import type * as Leaflet from 'leaflet'
import type { Taken } from '@/lib/map/map-layout'
import { ATLAS_FILES, atlasDrawer, type AtlasColours, type Geometry } from './map-atlas-draw'
import { canvasLayer, type View } from './map-canvas'
import { handsOff } from '@/lib/hands-off'
import { spareLine, waitForWindow } from '../warm-windows'
import { activeApiTransport } from '@/lib/api-transport'

const ATLAS = '/atlas'
/** Rows of [name, lat, lon, rank, ISO code] for labels: a lower rank shows from further out; the code is a country's, to name it in any language. */
type LabelRow = [string, number, number, number, string?]
export interface AtlasLabels { countries: LabelRow[]; cities: LabelRow[] }

/** Cities named in Russian and in Ukrainian (public/atlas/names-<lang>.json); the other languages keep the English name. */
const CITY_NAMES = new Set(['ru', 'uk'])
type Cities = Record<string, string>

// Keep only the public source bytes for this page. A second visit needs neither another round trip
// nor a resident map, canvas or worker. A failed request is retried when the map asks for it.
const files = new Map<string, Promise<ArrayBuffer>>()
function source(file: string, priority: RequestPriority = 'auto') {
  let pending = files.get(file)
  if (!pending) {
    pending = fetch(`${ATLAS}/${file}`, { priority }).then((r) => {
      if (!r.ok) throw Error(`${file}: ${r.status}`)
      return r.arrayBuffer()
    }).catch((error) => { files.delete(file); throw error })
    files.set(file, pending)
  }
  return pending
}

async function read<T>(file: string): Promise<T> {
  try { return JSON.parse(new TextDecoder().decode(await source(file))) as T }
  catch (error) { files.delete(file); throw error }
}

export async function warmAtlas() {
  if (!spareLine()) return
  const lang = document.documentElement.lang
  // Finish the base before its labels, just as offline preparation does.
  const names = [...ATLAS_FILES, 'labels.json', ...(CITY_NAMES.has(lang) ? [`names-${lang}.json`] : [])]
  for (let i = 0; i < names.length; i += 2) {
    await handsOff({ wait: waitForWindow })
    if (!navigator.onLine || !spareLine() || document.querySelector('.family-map')) return
    await Promise.all(names.slice(i, i + 2).map((file) => source(file, 'low')))
  }
}

/** The base map drawn in a worker where the browser can, else on the page; with the names of places in the reader's language. */
export async function loadAtlas(L: typeof Leaflet, lang: () => string, signal: AbortSignal) {
  const css = (name: string, or: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || or
  const colours = { sepia: css('--ink-faint', '#6b6455'), sea: css('--paper-dot', '#d9d2c2'), paper: css('--paper', '#f7f3ea') }
  const labels = read<AtlasLabels>('labels.json')
  // Not left unheard if the base map fails first; it is awaited below.
  labels.catch(() => {})
  const cities = new Map<string, Cities>()
  const askCities = async (code: string) => {
    if (!CITY_NAMES.has(code) || cities.has(code)) return
    cities.set(code, {})
    try { cities.set(code, await read<Cities>(`names-${code}.json`)) } catch { /* the English names stay */ }
  }
  const named = askCities(lang())
  const remote = await inWorker(L, colours, signal)
  signal.throwIfAborted()
  const base = remote ?? (await onPage(L, colours))
  const rows = await labels
  await named
  return { base, names: atlasNames(L, rows, lang, (code) => { void askCities(code); return cities.get(code) }) }
}

/** On the page's own thread: for a browser that cannot draw in a worker. */
async function onPage(L: typeof Leaflet, colours: AtlasColours) {
  // A proxy or an offline page can answer with HTML: anything but the files themselves is a failure, not a map.
  const files = await Promise.all(ATLAS_FILES.map((f) => read<Geometry>(f)))
  const draw = atlasDrawer(files, colours)
  return canvasLayer(L, 'atlas', (v: View) => draw(v.ctx, v))
}

/**
 * In a worker: the page's thread only puts finished pictures in place, so a pinch or a pan never waits for the coast
 * to be drawn. Nothing, if this browser cannot draw off the page; a file that does not come is a failure as on the page.
 */
async function inWorker(L: typeof Leaflet, colours: AtlasColours, signal: AbortSignal) {
  // Next's worker bootstrap depends on hashed chunks that may not have been
  // requested before connectivity was lost. The already-loaded drawer uses the same atlas.
  if (!activeApiTransport() && !navigator.onLine) return null
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || !('transferToImageBitmap' in OffscreenCanvas.prototype)) return null
  let worker: Worker
  try {
    worker = activeApiTransport()
      ? new Worker(process.env.NEXT_PUBLIC_DEMO_MAP_ATLAS_WORKER_JS ?? '/browser-demo/map-atlas.worker.js', { type: 'module' })
      : new Worker(new URL('./map-atlas.worker.ts', import.meta.url), { type: 'module' })
  } catch { return null }
  const waiting = new Map<number, (p: ImageBitmap | null) => void>()
  let next = 1
  const ready = new Promise<boolean>((resolve, reject) => {
    // Leaving before the layer is attached never fires Leaflet's onRemove.
    signal.addEventListener('abort', () => { worker.terminate(); resolve(false) }, { once: true })
    worker.onmessage = ({ data }) => {
      if (data.type === 'ready') {
        // On a cold switch the worker fetched what was missing while its script started.
        data.files.forEach((bytes: ArrayBuffer, i: number) => files.set(ATLAS_FILES[i], Promise.resolve(bytes)))
        resolve(true)
      } else if (data.type === 'error') reject(new Error(data.error))
      else if (data.type === 'drawn') { waiting.get(data.id)?.(data.picture); waiting.delete(data.id) }
    }
    // A worker that cannot start at all is no worse than none: the page draws instead.
    worker.onerror = () => { resolve(false); waiting.forEach((done) => done(null)); waiting.clear() }
  })
  try {
    const sources = await Promise.all(ATLAS_FILES.map((f) => files.get(f)))
    if (!signal.aborted) worker.postMessage({ type: 'init', colours, files: sources })
    if (!await ready) { worker.terminate(); return null }
  } catch (error) {
    worker.terminate()
    ATLAS_FILES.forEach((f) => files.delete(f))
    throw error
  }
  return canvasLayer(L, 'atlas', null, (view, pw, ph) => new Promise((done) => {
    const id = next++
    waiting.set(id, done)
    worker.postMessage({ type: 'draw', id, view, pw, ph })
  }), () => worker.terminate())
}

/**
 * Country and city names, placed greedily where nothing else is: big cities, then countries (never microstates,
 * Natural Earth label rank 6). Smaller cities (rank 4 and up, mostly towns that grew in the last century) are left
 * out: on a family's map they crowd the family's own places and help nobody find them. A name already on the map is
 * kept, not made again.
 */
function atlasNames(L: typeof Leaflet, labels: AtlasLabels, lang: () => string, citiesOf: (code: string) => Cities | undefined) {
  const shown = new Map<string, Leaflet.Marker>()
  const group = L.layerGroup()
  const place = (m: Leaflet.Map, taken: Taken) => {
    const z = m.getZoom(), view = m.getBounds().pad(0.2)
    const want = new Map<string, { row: LabelRow; cls: string; text: string }>()
    const code = lang(), cities = citiesOf(code), country = countryNames(code)
    // The name in the reader's language, else the English one: only the rows that are shown are asked.
    const put = (rows: LabelRow[], cls: string, charW: number, show: (rank: number) => boolean, local: (row: LabelRow) => string | undefined) => {
      for (const row of rows) {
        const [name, lat, lon, rank] = row
        if (!show(rank) || !view.contains([lat, lon])) continue
        const text = local(row) ?? name
        const at = m.latLngToContainerPoint([lat, lon]), w = (text.length * charW) / 2 + 6
        if (taken.first([[at.x - w, at.y - 9, at.x + w, at.y + 9]]) < 0) continue
        want.set(`${cls}|${text}|${lat}|${lon}`, { row, cls, text })
      }
    }
    // A city shows one zoom after its rank would allow, so the biggest come first and the map is not lettered over.
    const city = (r: number) => z >= 4 && r <= z - 3
    put(labels.cities, 'atlas-label atlas-city', 6.2, (r) => r <= 3 && city(r), (row) => cities?.[row[0]])
    put(labels.countries, 'atlas-label atlas-country', 8.4, (r) => r < 6 && r <= Math.max(2, z), (row) => (row[4] && country ? country(row[4]) : undefined))
    for (const [k, mk] of shown) if (!want.has(k)) { group.removeLayer(mk); shown.delete(k) }
    for (const [k, { row, cls, text }] of want) {
      if (shown.has(k)) continue
      const mk = L.marker([row[1], row[2]], { interactive: false, keyboard: false, icon: L.divIcon({ className: cls, html: '', iconSize: undefined }) }).addTo(group)
      mk.getElement()!.textContent = text
      shown.set(k, mk)
    }
  }
  return { group, place }
}

/** A country's name in a language from its ISO code; none for a language Intl does not know. */
const regions = new Map<string, ((iso: string) => string | undefined) | null>()
function countryNames(lang: string) {
  if (!regions.has(lang)) {
    try {
      const names = new Intl.DisplayNames([lang], { type: 'region' })
      regions.set(lang, (iso) => { try { const n = names.of(iso); return n && n !== iso ? n : undefined } catch { return undefined } })
    } catch { regions.set(lang, null) }
  }
  return regions.get(lang)
}
