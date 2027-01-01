import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AppProvider, type AppCtx } from '../lib/client'
import type { Entry, Shape } from '../lib/chronicle'
import { ChronicleMapDescription } from '../components/map/chronicle-map-description'

const entry = (key: string, fromYear: number, toYear: number, title: Entry['title'] = { en: key }) => ({ key, fromYear, toYear, title }) as Entry
const render = (entries: Entry[], shapes: Map<string, Shape>, year: number, story: string | null = null, showTitles = true) => renderToStaticMarkup(createElement(AppProvider, { value: { t: (key: string) => key, lang: 'en', archiveLang: 'en' } as AppCtx }, createElement(ChronicleMapDescription, { entries, shapes, year, story, showTitles })))

describe('the text counterpart of the chronicle map', () => {
  it('describes the active zones and their dated positions without including inactive entries', () => {
    const zone = { kind: 'zones', zones: [{ id: 'z', name: { en: 'Northern area' }, tone: 1, stages: [{ at: '1900', year: 1900, label: [2, 3], outline: { type: 'Polygon', coordinates: [] } }] }] } as Shape
    const text = render([entry('visible', 1900, 1910), entry('later', 1920, 1930)], new Map([['visible', zone], ['later', zone]]), 1905)
    expect(text).toContain('aria-label="History on the map"')
    expect(text).toContain('Northern area')
    expect(text).toContain('Date: 1900, Latitude: 3, Longitude: 2')
    expect(text).not.toContain('later')
  })
  it('gives route stops in order, including uncertain legs, and honors story focus', () => {
    const route = { kind: 'route', stops: [{ place: 'a', name: 'Port', lat: 1, lon: 2 }, { at: [4, 3], name: { en: 'Hill' } }], unsure: [0] } as Shape
    const place = { kind: 'places', places: [{ place: 'b', name: 'Village', lat: 5, lon: 6 }] } as Shape
    const text = render([entry('journey', 1900, 1910), entry('other', 1900, 1910)], new Map([['journey', route], ['other', place]]), 1905, 'journey')
    expect(text).toContain('<ol>')
    expect(text).toContain('Port</span>, Latitude: 1, Longitude: 2')
    expect(text).toContain('Uncertain route segment: <span lang="en">Hill</span>, Latitude: 3, Longitude: 4')
    expect(text).not.toContain('Village')
  })
  it('does not invent a title when the server withheld the entry words', () => {
    const place = { kind: 'places', places: [{ place: 'a', name: 'Port', lat: 1, lon: 2 }] } as Shape
    const text = render([entry('secret-key', 1900, 1910, {})], new Map([['secret-key', place]]), 1905)
    expect(text).toContain('Port')
    expect(text).not.toContain('secret-key')
    expect(render([entry('owner-title', 1900, 1910)], new Map([['owner-title', place]]), 1905, null, false)).not.toContain('owner-title')
  })
  it('marks a fallback place name with its actual language', () => {
    const route = { kind: 'route', stops: [{ at: [1, 2], name: { ru: 'Город' } }, { at: [3, 4] }] } as Shape
    expect(render([entry('route', 1900, 1910)], new Map([['route', route]]), 1905)).toContain('<span lang="ru">Город</span>')
  })
})
