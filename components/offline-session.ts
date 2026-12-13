import { loadMap } from './load-map'
import { loadPanel } from './card-host'

let preparation: Promise<void> | undefined
export function prepareSession(lang: string) {
  return preparation ??= warm(lang).catch(error => { preparation = undefined; throw error })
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
    const response = await fetch(url)
    if (!response.ok || !(await caches.match(url))) throw Error('Map unavailable')
  }
}
