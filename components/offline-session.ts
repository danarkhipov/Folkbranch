import { loadMap } from './map/load-map'
import { loadPanel } from './card-host'
import { preloadParts } from './lazy'
import { handsOff, sinceTouched, watchHands } from '@/lib/hands-off'
import { FULL_OFFLINE } from '@/lib/offline-flags'

/**
 * Ranks up to this are what a visitor reaches for first (the card, its pages and their editor, search,
 * adding a relative, the map): fetched at once on any line, and the other windows share much of their code, so they open
 * sooner for it too.
 */
const AT_ONCE = 5
/** A page that was this old when preparation began came over a slow line. */
const SLOW_AFTER_MS = 8000
/** How long such a line has to be left alone before the next of the rest is fetched. */
const QUIET_MS = 10_000

/**
 * The next moment to fetch something nobody has asked for. On a slow line that is after a quiet spell, so the windows the
 * visitor opens have the line to themselves; on a quick one the next moment the page is left alone will do.
 */
function turns() {
  watchHands()
  const quiet = performance.now() > SLOW_AFTER_MS ? QUIET_MS : 0
  return (rank = Infinity) => handsOff({ wait: () => rank > AT_ONCE && sinceTouched() < quiet })
}

let windows: Promise<ReturnType<typeof turns>> | null = null
/**
 * The code of the windows the app can open, fetched ahead so that a press finds it here: the person's card first, then the
 * others in order of rank. A browser asked to save data gets only the ones reached for first. Resolves with the turns
 * it waited for, for whatever is fetched after them.
 */
function preloadWindows() {
  return (windows ??= (async () => {
    const turn = turns()
    const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData
    await turn(AT_ONCE)
    await loadPanel()
    await preloadParts(turn, saving ? AT_ONCE : Infinity)
    return turn
  })().catch((error) => { windows = null; throw error }))
}

/** Fetches (for the cache) the file of a face of `family` whose range begins with `range`, without making it a font of the page. */
async function fetchFontFile(family: string, range: string) {
  for (const sheet of document.styleSheets) {
    let rules: CSSRuleList
    try { rules = sheet.cssRules } catch { continue }
    for (const rule of rules) {
      if (!(rule instanceof CSSFontFaceRule) || !rule.style.getPropertyValue('font-family').includes(family) || !rule.style.getPropertyValue('unicode-range').trim().toUpperCase().startsWith(range)) continue
      const url = /url\(["']?([^"')]+)["']?\)/.exec(rule.style.getPropertyValue('src'))?.[1]
      if (url) await fetch(new URL(url, sheet.href ?? location.href), { priority: 'low' } as RequestInit).catch(() => {})
      return
    }
  }
}

const prepared = new Map<string, Promise<void>>()
export async function prepareSession(lang: string) {
  // There is no service worker over plain HTTP (a tablet on the home network): the windows are still fetched ahead.
  // Asked with `in`: the build takes `!navigator.serviceWorker` for never true and drops the line.
  if (!('serviceWorker' in navigator)) { await preloadWindows(); return }
  if (!prepared.has(lang)) prepared.set(lang, warm(lang).catch(error => { prepared.delete(lang); throw error }))
  await prepared.get(lang)
}

// Keep private data in the authenticated tab. Only code and public geography go into Cache Storage.
async function warm(lang: string) {
  if (!navigator.serviceWorker?.controller) throw Error('Service worker unavailable')
  // The windows first, then what they ask for without a window of their own.
  const turn = await preloadWindows()
  await turn(AT_ONCE)
  await loadMap()
  // The faces a saved picture or PDF is written in; the service worker keeps them once fetched.
  if (FULL_OFFLINE) {
    await turn()
    for (const font of ['/fonts/Literata-SemiBold.ttf', '/fonts/GolosText-Regular.ttf']) if (!(await fetch(font, { priority: 'low' })).ok) throw Error('Fonts unavailable')
  }
  // Map labels can use extended Latin even with a Cyrillic interface: its file is fetched for them, not put to use. Loaded as a font of
  // the page (document.fonts.load) it made the browser lay out and paint every name on the chart anew, and a phone zooming out just
  // then showed it for seconds with holes: lines with no cards, paper with no dots.
  await fetchFontFile('Literata', 'U+0100')
  await import('leaflet')
  const { ATLAS_FILES } = await import('./map/map-atlas-draw')
  const files: string[] = [...ATLAS_FILES, 'labels.json']
  if (lang === 'ru' || lang === 'uk') files.push('names-' + lang + '.json')
  // A small batch cuts several round trips from preparation without keeping all
  // atlas responses in flight at once on a phone.
  for (let i = 0; i < files.length; i += 2) {
    await turn()
    await Promise.all(files.slice(i, i + 2).map(async (file) => {
      const url = '/atlas/' + file
      // The map itself revalidates these files when opened online.
      if (await caches.match(url)) return
      const response = await fetch(url, { priority: 'low' })
      if (!response.ok || !(await caches.match(url))) throw Error('Map unavailable')
    }))
  }
}
