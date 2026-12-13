import { loadMap } from './load-map'
import { loadPanel } from './card-host'

const prepared = new Map<string, Promise<void>>()
export async function prepareSession(lang: string, includeEditor: boolean) {
  if (!prepared.has(lang)) prepared.set(lang, warm(lang).catch(error => { prepared.delete(lang); throw error }))
  await prepared.get(lang)
  if (includeEditor) await import('./page-editor')
}

// Keep private data in the authenticated tab. Only code and public geography go into Cache Storage.
async function warm(lang: string) {
  if (!navigator.serviceWorker?.controller) throw Error('Service worker unavailable')
  await loadPanel()
  await import('./person-pages')
  await import('./person-pickers')
  await import('./quick-add')
  await loadMap()
  // Map labels can use extended Latin even with a Cyrillic interface.
  await document.fonts.load('14px "Literata Variable"', 'Ł').catch(() => {})
  await import('leaflet')
  const { ATLAS_FILES } = await import('./map-atlas-draw')
  const files: string[] = [...ATLAS_FILES, 'labels.json']
  if (lang === 'ru' || lang === 'uk') files.push('names-' + lang + '.json')
  for (const file of files) {
    const url = '/atlas/' + file
    // The map itself revalidates these files when opened online.
    if (await caches.match(url)) continue
    const response = await fetch(url, { priority: 'low' })
    if (!response.ok || !(await caches.match(url))) throw Error('Map unavailable')
  }
}
