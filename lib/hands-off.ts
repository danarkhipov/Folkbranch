// When the page is left alone. A window's file fetched ahead runs the moment it comes, and the largest take several frames:
// between two strokes of a zoom that is a jolt of the chart. So whatever nobody has asked for yet waits here first.

/** The next moment the page has nothing better to do (a second at the latest, so preparation still ends). */
export const idle = () => new Promise<void>((r) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(() => r(), { timeout: 1000 }) : setTimeout(r, 100)))

/** How long after a press, a key, a scroll or a pinch the page counts as left alone: the strokes of one zoom come closer together than this. */
export const STILL_MS = 1500
let touched = -Infinity
let watching = false

/** Counts from now: the hands are looked for, and the page has only just become usable. */
export function watchHands() {
  touched = performance.now()
  if (watching) return
  watching = true
  const note = () => { touched = performance.now() }
  for (const type of ['pointerdown', 'keydown', 'wheel', 'touchmove', 'touchend']) window.addEventListener(type, note, { capture: true, passive: true })
  window.addEventListener('pointermove', (e) => { if (e.buttons) note() }, { capture: true, passive: true })
}
export const sinceTouched = () => performance.now() - touched

/** The next idle moment of a page left alone; `wait` holds it longer, `stop` ends the waiting. */
export async function handsOff({ wait = () => false, stop = () => false }: { wait?: () => boolean; stop?: () => boolean } = {}) {
  const busy = () => !stop() && (sinceTouched() < STILL_MS || wait())
  do {
    while (busy()) await new Promise((r) => setTimeout(r, 150))
    await idle()
  } while (busy())
}

/** While the chart grows out of the loader (components/chart-reveal.ts) nothing else is put on it: no card, no face, no file. */
let growing = false
export const holdStill = (on: boolean) => { growing = on }
export const stillHeld = () => growing

/** The app has opened (the chart stands where the loader was): before that the line is the window's faces' alone. */
let opened = false
// And it counts as a touch: what waits for the page to be left alone waits from here, not from when the loader began to go (by
// the time the chart stood, those 1.5 s had passed, and the faces out of the window came just as the first pan could).
export const markOpened = () => { opened = true; touched = performance.now() }
export const isOpened = () => opened
