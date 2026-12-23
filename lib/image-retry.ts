// The one watcher of every picture the server sends, however it was put on the page.
// A picture that did not come (a bad line, or none) is not left broken until the page is reloaded: a clear stand-in takes its
// place, so what is behind it shows (the silhouette of a portrait, the tile of a photo), and it is asked for again when the
// connection returns, when the person comes back to the tab, and after pauses that grow. One the server says it does not
// have is not asked for again. And a photo that has come is uncovered once it is decoded (components/portrait.tsx).

/** A 1×1 clear picture: the tile keeps its place and its own background, with no broken-picture mark. */
export const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw=='
export const RETRY_AFTER_MS = [3000, 8000, 20_000, 45_000, 60_000]
/** How many photos are decoded at once: a chart full of them coming together must not hold the page. */
const DECODERS = 8

/** Whether `url` comes: asked for on the side, so the picture on the page never flashes broken again. `gone`: it never will. */
const comes = async (url: string): Promise<boolean | 'gone'> => {
  const probe = new Image()
  probe.src = url
  if (await new Promise<boolean>((resolve) => { probe.onload = () => resolve(true); probe.onerror = () => resolve(false) })) return true
  return fetch(url).then((r) => r.status === 404 || r.status === 410 ? 'gone' as const : false, () => false)
}

const seen = new Set<string>()
/** Whether this photo has been on the page already: then it is shown at once, with nothing in its place first. */
export const pictureSeen = (url: string) => seen.has(url)

export interface Watched { document: Document; window: Window; probe?: (url: string) => Promise<boolean | 'gone'> }

/** What is marked when a photo is here: the portrait around it, or the picture itself where its own background waits for it. */
const faceOf = (img: HTMLImageElement): HTMLElement | null => (img.classList?.contains('portrait-photo') ? img.parentElement : img.classList?.contains('picture-wait') ? img : null)

/** Starts watching; returns what stops it. */
export function watchPictures({ document: doc, window: win, probe = comes }: Watched) {
  const lost = new Map<HTMLImageElement, { url: string; shown: string }>()
  let timer: ReturnType<typeof setTimeout> | undefined
  let rounds = 0
  let asking = false

  const later = () => {
    clearTimeout(timer)
    if (lost.size) timer = setTimeout(() => void again(), RETRY_AFTER_MS[Math.min(rounds, RETRY_AFTER_MS.length - 1)])
  }
  const give = (img: HTMLImageElement, was: { url: string; shown: string }) => {
    lost.delete(img)
    // Someone else has put another picture there since: that one stands.
    if (img.getAttribute('src') !== was.shown) return
    delete img.dataset.lost
    img.setAttribute('src', was.url)
  }
  const again = async () => {
    if (asking || !lost.size) return
    if (win.navigator.onLine === false || doc.hidden) return later()
    asking = true
    rounds++
    for (const [img, was] of lost) if (!img.isConnected || img.getAttribute('src') !== was.shown) lost.delete(img)
    const urls = [...new Set([...lost.values()].map((w) => w.url))]
    // A few at a time: a chart full of portraits must not arrive as one burst on the line that has just come back.
    for (let i = 0; i < urls.length; i += 4) {
      await Promise.all(urls.slice(i, i + 4).map(async (url) => {
        const here = await probe(url)
        if (!here) return
        for (const [img, was] of lost) if (was.url === url) { if (here === 'gone') lost.delete(img); else give(img, was) }
      }))
    }
    asking = false
    later()
  }
  const note = (img: HTMLImageElement) => {
    const url = img.getAttribute('src') ?? ''
    // A picture that says itself what went wrong (the viewer) is left to do so.
    if (!url.startsWith('/api/') || img.dataset.ownErrors !== undefined) return
    const shown = BLANK
    lost.set(img, { url, shown })
    img.dataset.lost = ''
    seen.delete(url)
    const face = faceOf(img)
    if (face) delete face.dataset.here
    img.setAttribute('src', shown)
    rounds = 0
    later()
  }
  // Photos that have come, uncovered a few at a time as they are decoded. What has gone from the page meanwhile is let go.
  const ready: HTMLImageElement[] = []
  let decoding = 0
  const uncover = () => {
    while (decoding < DECODERS && ready.length) {
      const img = ready.shift()!, url = img.getAttribute('src') ?? ''
      if (!img.isConnected) continue
      decoding++
      void img.decode().catch(() => {}).then(() => {
        decoding--
        if (img.getAttribute('src') === url && img.naturalWidth) { seen.add(url); const face = faceOf(img); if (face) face.dataset.here = '' }
        uncover()
      })
    }
  }
  const came = (img: HTMLImageElement) => { if (img.getAttribute('src')?.startsWith('/api/') && faceOf(img)) { ready.push(img); uncover() } }
  const arrived = (e: Event) => { const el = e.target as HTMLImageElement; if (el?.tagName === 'IMG') came(el) }
  const failed = (e: Event) => { const el = e.target as HTMLImageElement; if (el?.tagName === 'IMG') note(el) }
  const back = () => { if (!doc.hidden) { rounds = 0; void again() } }
  doc.addEventListener('error', failed, true)
  doc.addEventListener('load', arrived, true)
  doc.addEventListener('visibilitychange', back)
  win.addEventListener('online', back)
  // Those that failed or came before anyone was watching.
  for (const img of Array.from(doc.images)) if (img.complete) { if (img.naturalWidth) came(img); else note(img) }
  return () => {
    clearTimeout(timer)
    doc.removeEventListener('error', failed, true)
    doc.removeEventListener('load', arrived, true)
    doc.removeEventListener('visibilitychange', back)
    win.removeEventListener('online', back)
    lost.clear()
  }
}
