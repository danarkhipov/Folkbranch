// How the chart comes out from under the loader as the app opens. The mark turns as it always does until everything is ready: the
// faces in the window come and are decoded, every other picture in sight too, the fonts are in, the chart is laid out and drawn
// under the cover (which lets 0.4 % through, so the browser paints it there, in its place, at its size). Only then does the mark
// spin up and go into a point (components/ui/loader.tsx), and the chart grows out of that very point: past its size and back, as a
// spring (a twentieth larger in 0.27 s, back in 0.19 s). What grows is the window onto the
// chart (.world-stage), as one layer: transform and opacity, on the compositor, and the page's thread has nothing to do meanwhile.
// Clipped to the window: grown out of a point, the chart's own layer showed the whole family at every size it passed through, and a
// phone had all of it to paint anew in a second, at sizes it had never painted (cards with no face, lines with no cards, the right
// side blank); and held as a point while it waited, nothing of it had been painted before it began. Now what grows is the picture
// already painted under the cover, and its paper stays.
// With reduced motion, and for a family of 250 or more, the cover only goes. This is for the opening alone.
import { holdStill, markOpened } from '@/lib/hands-off'
import { chartFaces } from '@/lib/chart-faces'
import { progress, progressMark, STEP } from './ui/loader-progress'

const inSight = (el: Element) => {
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight
}

/**
 * Resolves when the chart can be shown: the faces in sight have come and are decoded, and so is every other picture in sight (the
 * silhouettes, the drawn portraits), so that nothing is decoded while it grows. A face that does not come within `ms` is not
 * waited for: its silhouette stands, and it comes later. A person whose words alone are in sight has a face nobody is bringing
 * yet: it is not waited for either. The chart keeper also decodes a small copy for each off-screen portrait.
 */
export async function readyToReveal(ms: number, signal: AbortSignal) {
  const cards = [...document.querySelectorAll<HTMLElement>('.world > .pcard')].filter(inSight)
  const waiting = cards.flatMap((c) => [...c.querySelectorAll<HTMLElement>('.portrait')]).filter((f) => f.dataset.here === undefined && inSight(f))
  const from = performance.now(), keeper = chartFaces()
  const total = waiting.length + keeper.pending()
  let until = from + ms, previous = total
  const left = () => keeper.pending() + waiting.filter((f) => f.dataset.here === undefined && f.isConnected).length
  for (let n = left(); !signal.aborted; n = left()) {
    // As far as the faces, or the time they are given, whichever is further: the loader goes at the one or the other.
    const now = performance.now()
    if (n < previous) until = now + ms
    previous = n
    progress(STEP.faces, Math.round(1000 * (total ? 1 - n / total : 1)), 1000, 60)
    if (!n || now >= until) { progressMark(n ? 'faces-late' : 'faces'); break }
    await new Promise((r) => setTimeout(r, 40))
  }
  if (signal.aborted) return
  const pictures = [...document.querySelectorAll<HTMLImageElement>('.world img')].filter((i) => inSight(i))
  await Promise.race([Promise.all([...pictures.map((i) => i.decode().catch(() => {})), document.fonts?.ready]), new Promise((r) => setTimeout(r, 400))])
  // And a frame drawn with all of it, so that the growing begins over a picture already painted.
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
}

/** The spring: how large the chart is `t` ms into its growing, and how much of it is seen. */
export const GROW_MS = 460
const UP_MS = 270, SEEN_MS = 60, OVER = 1.05
const easeOut = (x: number) => 1 - (1 - x) ** 3
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2)
export const springAt = (t: number) => ({
  scale: t < UP_MS ? OVER * easeOut(t / UP_MS) : OVER - (OVER - 1) * easeInOut(Math.min(1, (t - UP_MS) / (GROW_MS - UP_MS))),
  opacity: Math.min(1, t / SEEN_MS),
})

/**
 * Brings the chart in: in `wait` ms it grows out of the loader's mark, where the mark is on the screen now. `opened` is called once it
 * stands. Returns what calls it off. What grows is the window onto the chart (.world-stage), about the mark's middle; when it ends it
 * has no transform of its own, so the chart is exactly where it was.
 */
export function revealChart(wait: number, opened: () => void) {
  // The app has opened: the faces out of the window may now be fetched ahead (lib/chart-faces.ts).
  const done = () => { markOpened(); chartFaces().again(); opened() }
  const world = document.querySelector<HTMLElement>('.world-stage > .world'), stage = world?.parentElement, mark = document.querySelector('.fb-loader-screen.cover .fb-loader')
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  // A large family (.world.large, from 250 people) comes as the cover goes, without growing: after the chart had grown, the first
  // zoom of six hundred people took a frame in twenty over 20 ms against one in sixty (tests/ui/zoom-large.mjs; cause not found).
  if (!world || !stage || !mark || still || typeof stage.animate !== 'function' || world.classList.contains('large')) {
    const timer = setTimeout(done, wait + 480)
    return () => clearTimeout(timer)
  }
  /** The growing about the mark's middle, where it is on the screen as it is now. */
  const frames = () => {
    const m = mark.getBoundingClientRect(), c = stage.getBoundingClientRect()
    const px = m.left + m.width / 2 - c.left, py = m.top + m.height / 2 - c.top
    const list: Keyframe[] = []
    for (let i = 0, n = 40; i <= n; i++) {
      const { scale, opacity } = springAt((GROW_MS * i) / n), s = Math.max(scale, 0.001)
      list.push({ offset: i / n, opacity, transform: `translate(${px * (1 - s)}px,${py * (1 - s)}px) scale(${s})` })
    }
    return list
  }
  // A layer of its own from now on, under the cover: the browser paints the window into it before the growing begins, at the size
  // it will end at (it is not held as a point meanwhile: as a point it was painted at no size at all). And nothing else is put on the
  // page until it stands (lib/hands-off.ts: the rest of the family and the faces out of the window wait).
  stage.style.willChange = 'transform, opacity'
  stage.classList.add('growing')
  // A pinch, a pan or a wheel while it grows is not lost, nor taken under a window still being scaled: the growing ends at once
  // (the chart stands where it ends), and the gesture goes on from there.
  const canvas = stage.parentElement as HTMLElement | null
  const cut = () => { if (!over && Number(grow.currentTime ?? 0) >= wait) grow.finish() }
  const INPUT = ['pointerdown', 'touchstart', 'wheel'] as const
  for (const type of INPUT) canvas?.addEventListener(type, cut, { capture: true, passive: true })
  holdStill(true)
  // Begins as the mark has gone into its point; the cover begins to go a frame later (loader.tsx), over a chart seen as nothing yet.
  const grow = stage.animate(frames(), { duration: GROW_MS, delay: wait, easing: 'linear' })
  void grow.ready.then(() => { const at = Number(grow.startTime ?? 0) + wait; progressMark('grow', at); progressMark('grown', at + GROW_MS) }, () => {})
  // Turned or resized before it begins (the cover and the chart are put anew): from where the mark is then.
  const now = () => { if (Number(grow.currentTime ?? 0) < wait) (grow.effect as KeyframeEffect).setKeyframes(frames()) }
  const again = () => requestAnimationFrame(() => requestAnimationFrame(now))
  addEventListener('resize', again)
  let over = false
  const end = () => { if (over) return; over = true; holdStill(false); removeEventListener('resize', again); grow.cancel(); stage.style.willChange = ''; stage.classList.remove('growing'); for (const type of INPUT) canvas?.removeEventListener(type, cut, { capture: true }) }
  grow.finished.then(() => { end(); done() }, () => {})
  // Called off (the loader taken away before the growing's last frame was handled, as on a busy page): it stands at once, and the
  // app opens all the same: without that the rest of the family was never drawn.
  return () => { if (over) return; end(); done() }
}
