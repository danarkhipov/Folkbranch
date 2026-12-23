// What the page does for an exported chart before the drawing: the portraits, the names and years, and the uploaded
// marker icons, each turned into something that can go to a worker. Then lib/export/render.ts draws.
import { portraitSource, squarePortrait } from '../portrait'
import { AVATAR, cardText, paperPortraitPx, pictureUrl, type MarkPicture, type PrintMark, type PrintMarks } from '../chart-style'
import { imageBox, imageScale, type ImageInput } from '../chart-image'
import { pictureCardsIn, sheetCardsIn } from './view-cards'
import type { PaperInput } from '../chart-paper'
import type { SvgInput } from '../chart-svg'
import type { PrintInput } from '../print-chart'
import type { LaidOutLegend } from '../legend-layout'
import type { Layout } from '../graph/layout'
import type { Person } from '../types'
import { pacer } from './pace'
import { render } from './render'
import type { RenderJob, RenderResult } from './render-jobs'
import { ExportCancelled } from './progress'

type Given = 'onProgress' | 'onEncode' | 'onSave' | 'pace' | 'portrait' | 'createCanvas' | 'texts'

export type ChartExport =
  | { kind: 'picture'; input: Omit<ImageInput, Given> }
  | { kind: 'pdf'; input: Omit<PrintInput, Given | 'sheetLabel'>; sheetLabels: string[] }
  | { kind: 'svg'; input: Omit<SvgInput, Given> }
  | { kind: 'sheets'; input: Omit<PaperInput, Given> }

/** `load`: the drawing's own code is being fetched, seconds on a slow line; then `draw` counts. */
export type ChartPhase = 'portraits' | 'load' | 'draw' | 'compress'

/** The longest side and the most pixels any browser makes a canvas: past these there is nothing to wait for. */
const NEVER_SIDE = 65_535, NEVER_AREA = 268_000_000
export function pictureCanBeMade(width: number, height: number, wanted: number) {
  const s = imageScale(width, height, wanted)
  const box = imageBox(width, height), w = box.w * s, h = box.h * s
  return w <= NEVER_SIDE && h <= NEVER_SIDE && w * h <= NEVER_AREA
}

/**
 * The portraits of everyone with a card. Drawn avatars go one by one: they cost the page its own time and nothing else.
 * Photos go a few at a time, as each waits for the line.
 */
async function portraits<T>(layout: Layout, persons: Person[], photos: boolean, make: (p: Person, turn: () => Promise<void>) => Promise<T>, on: (done: number, total: number) => void, signal: AbortSignal) {
  const drawn = persons.filter((p) => layout.cards.has(p.id))
  const out = new Map<string, T>()
  const pace = pacer(signal, 8)
  const queues = [drawn.filter((p) => !photos || !p.avatarMediaId), drawn.filter((p) => photos && p.avatarMediaId)]
  let done = 0
  on(0, drawn.length)
  const worker = async (queue: Person[]) => {
    for (let p = queue.pop(); p; p = queue.pop()) {
      // Starting a load costs time too: a drawn avatar is an SVG the page reads as soon as it is asked for.
      await pace()
      // A photo that will not load leaves the portrait drawn for those without one, as on the screen; failing that, a plain circle.
      try { out.set(p.id, await make(p, pace).catch((e) => { if (signal.aborted || !photos || !p.avatarMediaId) throw e; return make({ ...p, avatarMediaId: null }, pace) })) } catch { /* left out */ }
      if (signal.aborted) throw new ExportCancelled()
      on(++done, drawn.length)
    }
  }
  await Promise.all([worker(queues[0]), ...Array.from({ length: 4 }, () => worker(queues[1]))])
  return out
}

/** The marks and the legend with each uploaded icon as `as` makes it. */
async function withPictures(marks: PrintMarks | undefined, legend: LaidOutLegend | null | undefined, as: (c: MarkPicture) => Promise<MarkPicture>) {
  const found = new Set<MarkPicture>()
  const see = (m: PrintMark) => { if (m.picture) found.add(m.picture) }
  marks?.byPerson.forEach((v) => v.shown.forEach(see))
  marks?.legend?.groups.forEach((g) => g.items.forEach((i) => see(i.mark)))
  legend?.ops.forEach((op) => { if (op.k === 'marker') see(op.mark) })
  const made = new Map<MarkPicture, MarkPicture>()
  for (const c of found) { try { made.set(c, await as(c)) } catch { /* the plain tag */ } }
  const swap = (m: PrintMark): PrintMark => (m.picture ? { ...m, picture: made.get(m.picture) } : m)
  return {
    marks: marks && {
      byPerson: new Map([...marks.byPerson].map(([id, v]) => [id, { ...v, shown: v.shown.map(swap) }])),
      legend: marks.legend && { ...marks.legend, groups: marks.legend.groups.map((g) => ({ ...g, items: g.items.map((i) => ({ ...i, mark: swap(i.mark) })) })) },
    },
    legend: legend && { ...legend, ops: legend.ops.map((op) => (op.k === 'marker' ? { ...op, mark: swap(op.mark) } : op)) },
  }
}

/** Portraits already cut and decoded, kept by a preview that is drawn again and again. */
export type PortraitCache = Map<string, Promise<ImageBitmap>>

/** What a cache of portraits may hold, in pixels: a close-up asks for them at several sizes, and none is kept for ever. */
const CACHE_PIXELS = 32_000_000
const cachedPixels = (key: string) => { const px = Number(key.split(' ', 1)[0]); return px * px }
function trimCache(cache: PortraitCache, keep: string) {
  let total = 0
  for (const key of cache.keys()) total += cachedPixels(key)
  // The oldest go first (a Map keeps the order it was filled in; a portrait used again is moved to the end).
  for (const key of [...cache.keys()]) {
    if (total <= CACHE_PIXELS) break
    if (key === keep) continue
    total -= cachedPixels(key)
    cache.get(key)?.then((b) => b.close(), () => undefined)
    cache.delete(key)
  }
}

export async function exportChart(chart: ChartExport, { photos, signal, onPhase, cache }: { photos: boolean; signal: AbortSignal; onPhase: (phase: ChartPhase, done?: number, total?: number) => void; cache?: PortraitCache }): Promise<RenderResult> {
  const { layout, hiddenLabel, dates = true } = chart.input
  // A close-up needs only the people on the part it shows.
  const visible = chart.kind === 'picture' && chart.input.view ? pictureCardsIn(layout, chart.input.plan?.chartAt, chart.input.view)
    : chart.kind === 'sheets' && chart.input.view ? sheetCardsIn(layout, chart.input.plan, chart.input.view) : null
  const persons = visible ? chart.input.persons.filter((p) => visible.has(p.id)) : chart.input.persons
  const texts = new Map(persons.map((p) => [p.id, cardText(p, hiddenLabel, dates)]))
  const counted = (done: number, total: number) => onPhase('portraits', done, total)
  const bitmaps = (px: number) => portraits<CanvasImageSource>(layout, persons, photos, (p, turn) => {
    const make = async () => createImageBitmap(await squarePortrait(p, px, photos, turn, layout.style.faces))
    if (!cache) return make()
    // What goes to the worker is handed over for good (lib/export/render.ts): the kept one stays, a copy goes.
    // Kept under what it was made from, never under the person: hidden as a living relative, they are drawn without their photo.
    const key = `${px} ${portraitSource(p, photos, layout.style.faces)}`
    let kept = cache.get(key)
    if (kept) cache.delete(key)
    else { const made = (kept = make()); made.catch(() => { if (cache.get(key) === made) cache.delete(key) }) }
    cache.set(key, kept)
    trimCache(cache, key)
    return kept.then((bitmap) => createImageBitmap(bitmap))
  }, counted, signal)
  const asBitmaps = async (legend: LaidOutLegend | null | undefined, marks: PrintMarks | undefined) => withPictures(marks, legend, (c) => createImageBitmap(c as HTMLCanvasElement))
  let job: RenderJob
  if (chart.kind === 'picture') {
    const { input } = chart
    const wanted = input.wanted ?? 3, width = input.plan?.width ?? layout.bounds.w, height = input.plan?.height ?? layout.bounds.h
    if (input.scale === undefined && !pictureCanBeMade(width, height, wanted)) throw new Error('too-large')
    const faces = await bitmaps(Math.ceil(2 * AVATAR * (input.scale ?? imageScale(width, height, wanted))))
    const icons = await asBitmaps(input.plan?.legend, input.marks)
    job = { kind: 'picture', portraits: faces, input: { ...input, persons, texts, marks: icons.marks, plan: input.plan && { ...input.plan, legend: icons.legend ?? null } } }
  } else if (chart.kind === 'sheets') {
    const { input } = chart
    const faces = await bitmaps(Math.ceil(2 * AVATAR * input.plan.scale * input.scale))
    const icons = await asBitmaps(input.legend, input.marks)
    job = { kind: 'sheets', portraits: faces, input: { ...input, persons, texts, marks: icons.marks, legend: icons.legend } }
  } else {
    const { input } = chart
    const px = paperPortraitPx(input.plan.scale), quality = chart.kind === 'pdf' ? 0.86 : 0.8
    const faces = await portraits(layout, persons, photos, async (p, turn) => (await squarePortrait(p, px, photos, turn, layout.style.faces)).toDataURL('image/jpeg', quality), counted, signal)
    const icons = await withPictures(input.marks, input.legend, async (c) => pictureUrl(c))
    job = chart.kind === 'pdf'
      ? { kind: 'pdf', portraits: faces, sheetLabels: chart.sheetLabels, input: { ...chart.input, texts, marks: icons.marks, legend: icons.legend } }
      : { kind: 'svg', portraits: faces, input: { ...chart.input, texts, marks: icons.marks, legend: icons.legend } }
  }
  onPhase('load')
  return render(job, onPhase, signal)
}
