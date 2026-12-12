import { expect, it } from 'vitest'
import { categoryShown, chartLayersChanged, DEFAULT_CHART_LAYERS, parseChartLayers } from '../lib/chart-layers'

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
