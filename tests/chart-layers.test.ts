import { expect, it, vi } from 'vitest'
import { categoryShown, chartLayersChanged, DEFAULT_CHART_LAYERS, migrateChartLayers, parseChartLayers } from '../lib/chart-layers'
import { chartMarks, markerKinds } from '../lib/genogram'

it('reads old and damaged chart preferences with relationship lines on by default', () => {
  for (const raw of [null, 'null', 'not JSON', '{"ties":0,"tiesFocus":"true","legend":false}']) expect(parseChartLayers(raw)).toEqual(DEFAULT_CHART_LAYERS)
  expect(parseChartLayers('{"markers":false}')).toMatchObject({ markers: false, ties: true })
})

it('forgets what earlier builds stored for the lines and the legend button, which are gone', () => {
  const l = parseChartLayers('{"ties":true,"tiesFocus":true,"legend":false,"hidden":["bonds","tie:closeness","tie:closeness",0]}')
  expect(l).toEqual({ ...DEFAULT_CHART_LAYERS, hidden: ['bonds'] })
  expect(chartLayersChanged(l)).toBe(true)
  expect(chartLayersChanged(parseChartLayers('{"tiesFocus":true,"legend":false}'))).toBe(false)
  expect(categoryShown(l, 'closeness')).toBe(true)
  expect(categoryShown(l, 'bonds')).toBe(false)
})

it('turns every relationship line off with one switch', () => {
  expect(parseChartLayers('{"ties":false}').ties).toBe(false)
})

// Where the moved markers were before the catalogue's 13 categories.
const WERE_IN: Record<string, string[]> = { roles: ['kinkeeper', 'peacemaker'], identity: ['lgbtq', 'transgender', 'clergy', 'faith-change'] }

it.each(Object.entries(WERE_IN))('keeps what was switched off with "%s" off the chart and the printout after the markers moved', (category, moved) => {
  const layers = migrateChartLayers(JSON.stringify({ hidden: [category], photos: false }))
  const byId = new Map(markerKinds([]).map((k) => [k.id, k]))
  const card = { id: 'p', markers: moved.map((kind) => ({ id: kind, kind })) }
  expect(chartMarks([card], byId, layers).size).toBe(0)
  expect(layers).toMatchObject({ photos: false })
  expect(layers.hidden).toContain(category)
})

it('leaves a device that had nothing switched off as it was', () => {
  for (const raw of [null, 'not JSON', '{"hidden":[]}']) expect(migrateChartLayers(raw)).toEqual(DEFAULT_CHART_LAYERS)
  expect(migrateChartLayers('{"hidden":["health"]}').hidden).toEqual(['health'])
})

it('carries an earlier choice over once, under the new key, and never brings it back after a switch', async () => {
  const data = new Map([['folkbranch.chart.layers', '{"hidden":["identity"]}']])
  vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) })
  try {
    vi.resetModules()
    const first = await import('../lib/chart-layers')
    first.setChartLayers({ dates: false })
    expect(JSON.parse(data.get('folkbranch.chart.layers.2')!).hidden).toEqual(['identity', 'faith', 'gender'])
    first.setChartLayers({ hidden: ['identity'] })
    vi.resetModules()
    const again = await import('../lib/chart-layers')
    again.setChartLayers({})
    expect(JSON.parse(data.get('folkbranch.chart.layers.2')!).hidden).toEqual(['identity'])
  } finally { vi.unstubAllGlobals() }
})
