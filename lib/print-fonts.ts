// The two faces a printed chart and its legend are written in: loaded for the picture, for measuring the legend in the
// print dialog, and read as bytes for the PDF. Loaded only when someone prints.
let loading: Promise<void> | null = null

export function loadPrintFonts() {
  loading ??= (async () => {
    const faces = [new FontFace('FB Serif', 'url(/fonts/Literata-SemiBold.ttf)'), new FontFace('FB Sans', 'url(/fonts/GolosText-Regular.ttf)')]
    // A worker that draws the picture has a font set of its own.
    const set = typeof document !== 'undefined' ? document.fonts : (globalThis as unknown as { fonts: FontFaceSet }).fonts
    await Promise.all(faces.map(async (f) => { set.add(await f.load()) }))
  })().catch((e) => { loading = null; throw e })
  return loading
}

const FONT = { serif: '600 {px}px "FB Serif"', sans: '{px}px "FB Sans"', bold: '600 {px}px "FB Sans"' }
let ctx: CanvasRenderingContext2D | null = null
/** The width of a text in a legend's face, as the browser sets it: the same advances the PDF's font has. */
export function measureLegendText(text: string, size: number, face: keyof typeof FONT) {
  ctx ??= document.createElement('canvas').getContext('2d')
  if (!ctx) return text.length * size * 0.55
  ctx.font = FONT[face].replace('{px}', String(size))
  return ctx.measureText(text).width
}
