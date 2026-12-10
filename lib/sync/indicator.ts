// What the save indicator in the main bar shows, decided apart from React so it can be tested with fake timers.
// The engine's phase says what is true; this adds how long to look at it:
//   - a save that ends within SAVING_DELAY never shows a spinner (no flicker), it goes straight to "saved";
//   - "saved" is held for SAVED_HOLD, then the indicator rests (quiet icon, no words);
//   - a new save interrupts the hold at once; trouble, offline and the like replace everything and clear the timers.
import type { SyncPhase } from './engine'

export type IndicatorPhase = SyncPhase | 'restarting'
/** What is drawn: the three of a healthy save, or the engine's own phase. */
export type IndicatorView = 'resting' | 'saving' | 'saved' | Exclude<IndicatorPhase, 'idle' | 'saving'>

/** A save shorter than this shows no spinner. */
export const SAVING_DELAY = 300
/** "Saved" with its words stays this long, then the quiet icon stays. */
export const SAVED_HOLD = 2500

/** The view before any timer has run: what to draw on the first paint. */
export const firstView = (phase: IndicatorPhase): IndicatorView => (phase === 'idle' || phase === 'saving' ? 'resting' : phase)
/** The states that are buttons: the person can do something about them. Everything else only says. */
export const needsAction = (view: IndicatorView) => view === 'stalled' || view === 'error' || view === 'conflict' || view === 'auth'

export interface Timers { set: (fn: () => void, ms: number) => unknown; clear: (id: unknown) => void }
const real: Timers = { set: (fn, ms) => setTimeout(fn, ms), clear: (id) => clearTimeout(id as ReturnType<typeof setTimeout>) }

export function createIndicator(onView: (v: IndicatorView) => void, timers: Timers = real) {
  let prev: IndicatorPhase | null = null
  let view: IndicatorView = 'resting'
  let delay: unknown = null
  let hold: unknown = null
  const show = (v: IndicatorView) => { if (v !== view) { view = v; onView(v) } }
  const stop = () => { if (delay !== null) timers.clear(delay); if (hold !== null) timers.clear(hold); delay = hold = null }
  return {
    get view() { return view },
    update(phase: IndicatorPhase) {
      const was = prev
      prev = phase
      if (phase === was) return
      if (phase === 'saving') {
        if (hold !== null) { timers.clear(hold); hold = null }
        // Anything on show (the check, a notice) gives way at once; only from rest does the flicker guard wait.
        if (view !== 'resting') { show('saving'); return }
        if (delay === null) delay = timers.set(() => { delay = null; show('saving') }, SAVING_DELAY)
        return
      }
      stop()
      if (phase === 'idle') {
        // Anything that ends in "all saved" is told once, after the first paint too (back online and sent: saved).
        if (was === null) { show('resting'); return }
        show('saved')
        hold = timers.set(() => { hold = null; show('resting') }, SAVED_HOLD)
        return
      }
      show(phase)
    },
    dispose: stop,
  }
}
