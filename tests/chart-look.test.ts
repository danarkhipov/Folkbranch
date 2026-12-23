// The look of the family chart: what is saved and who may save it, how a damaged or newer setting is read, the harmony
// rules, and that a look changes every way the chart is drawn while the app's own look changes none of them.
import { statSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { captionPaper, DATE_INK } from '../lib/chart-style'
import { describe, expect, it, vi } from 'vitest'
import { alongOutline, avatarBox, avatarInk, avatarOutline, type AvatarStyle } from '../lib/chart-avatar'
import { chartStyleOf, contrastOf, DEFAULT_LOOK, LOOK_CHOICES, visibleLookControls, LOOK_KEYS, LOOK_PRESETS, LOOK_VALUES, lookDiff, lookNotes, MIN_CONTRAST, PAPER_COLORS, readLook, type ChartLook } from '../lib/chart-look'
import { sheetMarks, tileBlob } from '../lib/chart-sheet'
import { DEFAULT_CHART_STYLE, resolveChartStyle } from '../lib/graph/edge-paths'
import { layoutAside, layoutFamily } from '../lib/graph/layout'
import { inventedFamily, lookSample, styleFamily } from '../lib/look-sample'
import { getSetting, setSetting } from '../lib/ops/app-config'
import { getChartLook, setChartLook } from '../lib/ops/chart-look'
import type { Actor } from '../lib/ops/core'
import type { Graph } from '../lib/types'

const as = (role: Actor['role']): Actor => ({ userId: role, name: role, role, personId: null })
const album = LOOK_PRESETS.find((p) => p.id === 'album')!.look
const WORDS = [['Grandfather', 'Grandmother'], ['Father', 'Mother'], ['Son', 'Daughter'], ['Grandson', 'Granddaughter']] as const
const all = <K extends keyof typeof LOOK_VALUES>(key: K) => LOOK_VALUES[key] as readonly unknown[] as readonly ChartLook[K][]

describe('saving', () => {
  it('keeps the owner\'s look, and the app\'s own look as no setting at all', () => {
    expect(getChartLook()).toEqual(DEFAULT_LOOK)
    setChartLook(as('owner'), album)
    expect(getChartLook()).toEqual(album)
    setChartLook(as('owner'), DEFAULT_LOOK)
    expect(getSetting('chartLook')).toBeNull()
  })
  it('is refused to editors and readers, and to a look that is not one', () => {
    setChartLook(as('owner'), album)
    for (const role of ['editor', 'reader'] as const) expect(() => setChartLook(as(role), DEFAULT_LOOK)).toThrow()
    for (const bad of [{}, { ...album, paper: 'neon' }, { ...album, round: 40 }, { ...album, extra: 1 }]) expect(() => setChartLook(as('owner'), bad)).toThrow()
    expect(getChartLook()).toEqual(album)
  })
  it('reads a damaged or a newer setting part by part', () => {
    setSetting('chartLook', '{broken')
    expect(getChartLook()).toEqual(DEFAULT_LOOK)
    setSetting('chartLook', JSON.stringify({ ...album, shape: 'hexagon', round: 2.1, dot: 7, later: true }))
    expect(getChartLook()).toEqual({ ...album, shape: DEFAULT_LOOK.shape, round: 2, dot: DEFAULT_LOOK.dot })
    expect(readLook([1])).toEqual(DEFAULT_LOOK)
  })
  it('takes a choice there is no longer for the nearest of today\'s, and keeps the rest of that look', () => {
    const old = { ...album, lineColor: 'brown', unionColor: 'brown', width: 3, shape: 'oval', frame: 'thick', frameColor: 'rust', edge: 'ticks', paper: 'ochre' }
    expect(readLook(old)).toEqual({ ...album, lineColor: 'grey', unionColor: 'grey', shape: 'circle', frame: 'normal', frameColor: 'gold', edge: 'dashed', paper: 'parchment' })
    setSetting('chartLook', JSON.stringify(old))
    expect(() => setChartLook(as('owner'), getChartLook())).not.toThrow()
    for (const { look } of LOOK_PRESETS) expect(readLook(JSON.stringify(look))).toEqual(look)
  })
})

describe('harmony', () => {
  it('every line and frame stands out from its paper, whatever is chosen together', () => {
    for (const paper of all('paper')) for (const lineColor of all('lineColor')) for (const frameColor of all('frameColor')) {
      const look = { ...DEFAULT_LOOK, paper, lineColor, unionColor: 'olive' as const, frameColor, shape: 'square' as const }
      const s = chartStyleOf(look), on = PAPER_COLORS[paper]
      expect(contrastOf(s.colors!.line, on), `${lineColor} on ${paper}`).toBeGreaterThanOrEqual(MIN_CONTRAST)
      expect(contrastOf(s.colors!.union, on)).toBeGreaterThanOrEqual(MIN_CONTRAST)
      if (s.avatar!.color) expect(contrastOf(s.avatar!.color, on), `${frameColor} on ${paper}`).toBeGreaterThanOrEqual(MIN_CONTRAST)
    }
  })
  it('names, years and the accent read on every paper', () => {
    for (const [id, paper] of Object.entries(PAPER_COLORS)) for (const text of ['#2a2620', '#5c564a', '#a4502e']) expect(contrastOf(text, paper), `${text} on ${id}`).toBeGreaterThanOrEqual(4.5)
    for (const paper of Object.values(PAPER_COLORS)) expect(contrastOf(DATE_INK, captionPaper(paper))).toBeGreaterThanOrEqual(4.5)
  })
  it('says when a colour was darkened, and only then', () => {
    const ids = (patch: Partial<ChartLook>) => lookNotes({ ...DEFAULT_LOOK, ...patch }).map((n) => n.id)
    expect(ids({ lineColor: 'ink', paper: 'kraft' })).toEqual([])
    expect(ids({})).toEqual([])
  })
  it('a suggestion, once taken, is not made again', () => {
    for (const look of [DEFAULT_LOOK, { ...DEFAULT_LOOK, pattern: 'grid' as const, lines: 'smooth' as const }]) {
      let now: ChartLook = look
      for (const n of lookNotes(look)) if (n.fix) now = { ...now, ...n.fix }
      expect(lookNotes(now).filter((n) => n.fix)).toEqual([])
    }
  })
  it('a dot is wider than any marriage line it sits on, or is not there at all', () => {
    for (const marriage of all('marriage')) {
      const s = resolveChartStyle(chartStyleOf({ ...DEFAULT_LOOK, marriage, dot: 'small' }))
      expect(2 * s.dotR).toBeGreaterThan(marriage === 'double' ? 3 * s.lineWidth : s.unionWidth)
      expect(resolveChartStyle(chartStyleOf({ ...DEFAULT_LOOK, marriage, dot: 'none' })).dotR).toBe(0)
    }
  })
  it('the ready looks need no correction, the app\'s own aside', () => {
    for (const { id, look } of LOOK_PRESETS) if (id !== 'classic') expect(lookNotes(look), id).toEqual([])
    expect(new Set(LOOK_PRESETS.map((p) => JSON.stringify(p.look))).size).toBe(LOOK_PRESETS.length)
  })
})

describe('what is drawn', () => {
  const family = inventedFamily(WORDS)
  it('the app\'s own look is the very style there was before', () => {
    expect(chartStyleOf({ ...DEFAULT_LOOK })).toBe(DEFAULT_CHART_STYLE)
    expect(resolveChartStyle(DEFAULT_CHART_STYLE).round).toBe(1)
  })
  it('a change of one part leaves the others as they were', () => {
    const s = chartStyleOf({ ...DEFAULT_LOOK, round: 2 })
    expect([s.colors, s.avatar, s.sheet, s.faces]).toEqual([undefined, undefined, undefined, undefined])
    expect(chartStyleOf({ ...DEFAULT_LOOK, round: 2 })).toBe(s)
  })
  it('straight lines have no small steps aside; stepped ones keep the rows as they settled', () => {
    const xs = (look: ChartLook) => [...layoutFamily(family, { style: chartStyleOf(look) }).cards.values()].map((c) => Math.round(c.x))
    const straight = xs({ ...DEFAULT_LOOK, round: 2 })
    expect(straight).toEqual(xs(DEFAULT_LOOK))
    expect(xs({ ...DEFAULT_LOOK, route: 'stepped' })).not.toEqual(straight)
  })
  it('a preview laid out aside leaves the open chart its order', () => {
    const open = layoutFamily(family, {})
    layoutAside(lookSample(family, null, WORDS).near, {})
    expect(layoutFamily(family, {}).cards).toEqual(open.cards)
  })
  it('smooth lines of many children share a bar; one or two near children have a curve each, and no line passes over a portrait', () => {
    const many: Graph = { persons: [], parentChild: [], unions: [] }, p = (id: string, sex: 'M' | 'F') => ({ ...family.persons[0], id, sex, givenName: 'A' })
    many.persons.push(p('f', 'M'), p('m', 'F'), ...Array.from({ length: 6 }, (_, i) => p(`c${i}`, 'M')))
    many.unions.push({ ...family.unions[0], id: 'u', aId: 'f', bId: 'm' })
    for (let i = 0; i < 6; i++) for (const parentId of ['f', 'm']) many.parentChild.push({ ...family.parentChild[0], id: `${parentId}${i}`, parentId, childId: `c${i}` })
    const smooth = chartStyleOf({ ...DEFAULT_LOOK, lines: 'smooth', round: 2.5 })
    for (const rootsBelow of [true, false]) {
      const l = layoutFamily(many, { style: smooth, rootsBelow })
      expect(l.edges.every((e) => !e.path.includes('C'))).toBe(true)
      expect(layoutFamily(lookSample(family, null, WORDS).near, { style: smooth, rootsBelow }).edges.some((e) => e.path.includes('C'))).toBe(true)
      // Every point of every line, against every portrait it does not belong to.
      const at = [...l.cards.values()]
      for (const e of l.edges) for (const [, x, y] of e.path.matchAll(/(-?[\d.]+) (-?[\d.]+)(?=[A-Z]|$)/g)) for (const c of at) if (c.id !== e.childId && !e.parentIds.includes(c.id)) expect(Math.hypot(Number(x) - c.x, Number(y) - c.y - 34)).toBeGreaterThan(34)
    }
  })
})

describe('frames and papers', () => {
  const frame = (patch: Partial<AvatarStyle>): AvatarStyle => ({ shape: 'circle', ring: 2.5, mat: true, edge: 'none', color: null, ...patch })
  it('every frame stays clear of the name under it and is a whole path', () => {
    for (const shape of LOOK_VALUES.shape) for (const edge of LOOK_VALUES.edge) for (const ring of [0, 1.5, 2.5]) {
      const { under, over } = avatarInk(frame({ shape, edge, ring }), '#123456')
      for (const ink of [...under, ...over]) {
        expect(ink.d, `${shape} ${edge} ${ring}`).toMatch(/^M[-\d. MLHVAZ]+$/)
        const ys = [...ink.d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((m) => Math.abs(Number(m[2])))
        expect(Math.max(...ys)).toBeLessThanOrEqual(37)
      }
      expect(over.length).toBe(ring ? 1 : 0)
    }
  })
  it('points go evenly round the outline', () => {
    for (const shape of LOOK_VALUES.shape) {
      const a = frame({ shape }), { points, length } = alongOutline(a, 0, 40), b = avatarBox(a)
      const gaps = points.map((p, i) => Math.hypot(points[(i + 1) % 40].x - p.x, points[(i + 1) % 40].y - p.y))
      expect(Math.max(...gaps)).toBeLessThan((length / 40) * 1.05)
      expect(Math.max(...points.map((p) => p.x))).toBeCloseTo(b.hw, 0)
    }
    expect(avatarOutline(frame({}), 0, { k: 2, cx: 60, cy: 60 })).toContain('M0 60')
  })
  it('fetches only the bundled paper textures', async () => {
    const request = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('paper'))
    const tile = (url: string) => tileBlob({ paper: '#fff', pattern: 'none', ink: '#000', tile: { url, side: 192 } })
    try {
      expect(await tile('https://example.org/textures/linen.webp')).toBeNull()
      expect(await tile('/textures/../other.webp')).toBeNull()
      expect(request).not.toHaveBeenCalled()
      for (const name of LOOK_VALUES.paper.filter(name => name !== 'milk')) {
        expect(await (await tile(`/textures/${name}.webp`))?.text()).toBe('paper')
      }
    } finally { request.mockRestore() }
  })
  it('the pattern covers the page and never grows without end', () => {
    expect(sheetMarks({ paper: '#fff', pattern: 'none', ink: '#000' }, 0, 0, 100, 100)).toBe('')
    expect(sheetMarks({ paper: '#fff', pattern: 'dots', ink: '#000' }, 0, 0, 100, 100).split('Z').length - 1).toBe(25)
    expect(sheetMarks({ paper: '#fff', pattern: 'dots', ink: '#000' }, 0, 0, 90_000, 9_000).split('Z').length).toBeLessThan(61_000)
  })
})

describe('whom the preview shows', () => {
  const invented = inventedFamily(WORDS)
  it('a couple with their children, and about twenty around them, from the family itself', () => {
    const big: Graph = { persons: [], parentChild: [], unions: [] }
    for (let i = 0; i < 50; i++) {
      const re = (id: string) => `${i}-${id}`
      big.persons.push(...invented.persons.map((p) => ({ ...p, id: re(p.id) })))
      big.parentChild.push(...invented.parentChild.map((l) => ({ ...l, id: re(l.id), parentId: re(l.parentId), childId: re(l.childId) })))
      big.unions.push(...invented.unions.map((u) => ({ ...u, id: re(u.id), aId: re(u.aId), bId: re(u.bId) })))
    }
    const child = big.parentChild.find((l) => l.childId.startsWith('7-'))!.childId
    const s = lookSample(big, child, WORDS)
    expect(s.invented).toBe(false)
    expect(s.near.persons.map((p) => p.id)).toContain(child)
    expect([s.near.persons.length, s.near.unions.length, s.near.parentChild.length]).toEqual([4, 1, 4])
    expect(s.far.persons.length).toBe(20)
    expect(s.far.persons.every((p) => p.id.startsWith('7-'))).toBe(true)
  })
  it('invented people when the family is too small', () => {
    const s = lookSample({ persons: [], parentChild: [], unions: [] }, null, WORDS)
    expect([s.invented, s.near.persons.length, s.far.persons.length]).toEqual([true, 4, 20])
  })
  it('never someone hidden close up', () => {
    const g = { ...invented, persons: invented.persons.map((p, i) => (i < 8 ? { ...p, hidden: true } : p)) }
    expect(lookSample(g, null, WORDS).near.persons.some((p) => p.hidden)).toBe(false)
  })
})

it('every paper has its grain among the app\'s files, small, and the same tone as its colour', async () => {
  for (const paper of LOOK_VALUES.paper) {
    const sheet = chartStyleOf({ ...DEFAULT_LOOK, paper, pattern: 'none' }).sheet!
    if (paper === 'milk') { expect(sheet.tile).toBeUndefined(); continue }
    const file = join(process.cwd(), 'public', sheet.tile!.url)
    expect(statSync(file).size, paper).toBeLessThan(50 * 1024)
    const { channels } = await sharp(file).stats(), { width } = await sharp(file).metadata()
    expect(width).toBe(2 * sheet.tile!.side)
    channels.slice(0, 3).forEach((c, i) => { expect(Math.abs(c.mean - parseInt(sheet.paper.slice(1 + 2 * i, 3 + 2 * i), 16)), paper).toBeLessThan(1.2); expect(c.stdev, paper).toBeLessThan(4) })
  }
})

it('the parts of a look are listed once, and a difference names them', () => {
  expect([...LOOK_KEYS].sort()).toEqual([...Object.keys(LOOK_VALUES), 'round', 'mat'].sort())
  expect(lookDiff(DEFAULT_LOOK, { ...DEFAULT_LOOK, round: 2, paper: 'white' })).toEqual(['round', 'paper'])
})

it('offers one grey and reads both old greys and all old dot settings', () => {
  expect(LOOK_CHOICES.lineColor).toEqual(['grey', 'ink', 'teal', 'olive', 'plum'])
  for (const lineColor of ['classic', 'grey']) for (const dot of LOOK_VALUES.dot) {
    expect(readLook({ lineColor, dot })).toEqual({ ...DEFAULT_LOOK, lineColor: 'grey', dot })
  }
})

it('keeps hidden choices without drawing them', () => {
  const look = readLook({ frame: 'none', frameColor: 'gold', edge: 'stamp', lines: 'square', pattern: 'none' })
  expect(visibleLookControls(look)).toEqual({ frameColor: false, edge: false, mat: true, round: false, contrast: false })
  expect(chartStyleOf(look).avatar).toMatchObject({ edge: 'none', color: null })
  const restored = { ...look, frame: 'thin' as const }
  expect(visibleLookControls(restored).mat).toBe(false)
  expect(chartStyleOf(restored).avatar).toMatchObject({ edge: 'stamp', color: '#96722f' })
})

it('shows both routes in either direction and no junction on either childless marriage', () => {
  const g = styleFamily(WORDS, ['Former wife', 'Wife'])
  const names = new Map(g.persons.map((p) => [p.id, p.givenName]))
  expect(g.unions.filter((u) => names.get(u.aId) === 'Son').map((u) => [u.endDate, names.get(u.bId)])).toEqual([['2013', 'Former wife'], ['', 'Wife']])
  for (const rootsBelow of [false, true]) {
    const layout = (straight: boolean) => layoutAside(g, { rootsBelow, style: { straight } })
    const l = layout(true)
    expect(new Set([...l.cards.values()].map((c) => c.y)).size).toBe(3)
    expect(l.unions.map((u) => u.hasChildren)).toEqual([true, true, true, false, false])
    expect(l.unions.filter((u) => u.union.endDate)).toHaveLength(1)
    expect(l.edges.some((e) => !e.path.includes('Q'))).toBe(true)
    expect(layout(false).edges.every((e) => e.path.includes('Q'))).toBe(true)
  }
})
