// Gets the markers of a print or picture ready before drawing: an uploaded icon becomes a small square picture both
// the canvas and the PDF can take (a PDF holds PNG and JPEG, not SVG or WebP, so every upload is redrawn as PNG
// pixels), and a Lucide icon outside the catalogue gets its real outline. Loaded only when someone prints.
import type { PrintMark, PrintMarks } from './chart-style'
import { nodePaths } from './genogram-paths'

/** Pixels a side: sharp at the size a marker prints, small enough to keep the file light. */
const SIDE = 96

/** The upload drawn into a square, kept in proportion; null when the browser cannot draw it or would not let it out. */
async function rasterise(url: string): Promise<HTMLCanvasElement | null> {
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const w = img.naturalWidth || SIDE, h = img.naturalHeight || SIDE
    const k = SIDE / Math.max(w, h)
    const c = document.createElement('canvas')
    c.width = c.height = SIDE
    c.getContext('2d')!.drawImage(img, (SIDE - w * k) / 2, (SIDE - h * k) / 2, w * k, h * k)
    // A canvas the browser counts as tainted would stop the whole picture from being saved: test it here.
    c.toDataURL('image/png')
    return c
  } catch {
    return null
  }
}

/** The marks with every picture and outline in place. Whatever cannot be loaded stays the plain tag. */
export async function readyMarks(marks: PrintMarks): Promise<PrintMarks> {
  const all = [...[...marks.byPerson.values()].flatMap((v) => v.shown), ...(marks.legend?.groups.flatMap((g) => g.items.map((i) => i.mark)) ?? [])]
  const images = [...new Set(all.flatMap((m) => (m.image ? [m.image] : [])))]
  const icons = [...new Set(all.flatMap((m) => (m.icon && !m.image ? [m.icon] : [])))]
  const pictures = new Map(await Promise.all(images.map(async (u) => [u, await rasterise(u)] as const)))
  const paths = new Map<string, string[]>()
  if (icons.length) {
    const { loadIconNode } = await import('./lucide-load')
    await Promise.all(icons.map(async (n) => { const node = await loadIconNode(n); if (node) paths.set(n, nodePaths(node)) }))
  }
  const ready = (m: PrintMark): PrintMark => {
    const picture = m.image ? pictures.get(m.image) : undefined
    if (picture) return { ...m, picture }
    const outline = m.icon && !m.image ? paths.get(m.icon) : undefined
    return outline ? { ...m, paths: outline } : m
  }
  return {
    byPerson: new Map([...marks.byPerson].map(([id, v]) => [id, { ...v, shown: v.shown.map(ready) }])),
    legend: marks.legend && { ...marks.legend, groups: marks.legend.groups.map((g) => ({ ...g, items: g.items.map((i) => ({ ...i, mark: ready(i.mark) })) })) },
  }
}
