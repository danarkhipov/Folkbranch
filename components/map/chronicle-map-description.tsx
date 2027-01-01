'use client'
// A textual counterpart to the chronicle canvas: named zones, route stops and their coordinates at this moment.
import { useWords } from '@/lib/client'
import { activeAt, pickText, textLanguage, zoneBlend, type Entry, type RouteStop, type Shape } from '@/lib/chronicle'

export function ChronicleMapDescription({ entries, shapes, year, story, showTitles }: { entries: Entry[]; shapes: Map<string, Shape>; year: number; story: string | null; showTitles: boolean }) {
  const { t, lang, archiveLang } = useWords()
  const current = activeAt(entries, year).filter((entry) => shapes.has(entry.key) && (!story || entry.key === story))
  if (!current.length) return null
  const coords = (lat: number | undefined, lon: number | undefined) => lat === undefined || lon === undefined ? '' : `, ${t('Latitude')}: ${lat}, ${t('Longitude')}: ${lon}`
  const stop = (item: RouteStop) => {
    if ('place' in item) return <><span lang={item.name ? archiveLang : undefined}>{item.name || t('No name')}</span>{coords(item.lat, item.lon)}</>
    const name = pickText(item.name, lang, archiveLang)
    return <><span lang={textLanguage(item.name, lang, archiveLang)}>{name || t('No name')}</span>{coords(item.at[1], item.at[0])}</>
  }
  return <section className="sr-only" aria-label={t('History on the map')}>
    <ul>{current.map((entry) => {
      const shape = shapes.get(entry.key)!
      const title = (showTitles && pickText(entry.title, lang, archiveLang)) || t('History on the map')
      return <li key={entry.key}>
        <span lang={showTitles ? textLanguage(entry.title, lang, archiveLang) : undefined}>{title}</span>{' '}
        {shape.kind === 'zones' && <ul>{shape.zones.map((zone) => {
          const blend = zoneBlend(zone, year)
          return blend && <li key={zone.id}><span lang={textLanguage(zone.name, lang, archiveLang)}>{pickText(zone.name, lang, archiveLang)}</span>, {t('Date')}: {blend.a.at}{blend.a.label && coords(blend.a.label[1], blend.a.label[0])}</li>
        })}</ul>}
        {shape.kind === 'places' && <><span>{t('Places')}</span><ul>{shape.places.map((item, i) => <li key={i}>{stop(item)}</li>)}</ul></>}
        {shape.kind === 'route' && <><span>{t('Routes')}</span><ol>{shape.stops.map((item, i) => <li key={i}>{i > 0 && shape.unsure?.includes(i - 1) ? `${t('Uncertain route segment')}: ` : ''}{stop(item)}</li>)}</ol></>}
      </li>
    })}</ul>
  </section>
}
