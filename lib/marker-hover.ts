/*
 * When a card's marker list is open, and why: one small state machine for the mouse, a tap and the keyboard, instead of
 * timers and "do not reopen" flags spread over the chart. Pure: it knows no DOM; the chart tells it where the pointer is
 * (`pointer`) and what was tapped or focused, and it says what is open (`onChange`).
 *
 *   idle ── pointer on a badge ──▶ pending-open(badge) ── OPEN_DELAY ──▶ open(badge, hover)
 *   open(hover) ── pointer off the badge and its list ──▶ pending-close ── CLOSE_DELAY ──▶ idle
 *                  (a few pixels' overshoot over bare chart: NEAR_DELAY instead)
 *   open(hover) ── pointer rests on another badge ──▶ SWITCH_DELAY ──▶ open(that badge, hover)
 *   pending-close ── pointer back on the badge or list ──▶ open(hover); on another badge ──▶ pending-open(it) at SWITCH_DELAY
 *   A pointer still moving faster than SWEEP_SPEED over the last SWEEP_WINDOW ms is sweeping, not aiming: its wait to open
 *   starts again until it slows, so a mouse crossing the chart opens nothing.
 *   any ── mouse click ──▶ open(badge, hover) at once: it then follows the mouse like any hover list
 *   any ── tap ──▶ open(badge, tap); focus from the keyboard ──▶ open(badge, keyboard)
 *   a list opened by a tap or the keyboard ignores the pointer: it goes by `close()` (an outside tap, Escape, ✕, blur).
 *
 * A closed list does not reopen under a mouse that is still resting on its badge. That is not a flag that can stick: it
 * is lifted as soon as the pointer is anywhere else, and in any case after BLOCK_MS.
 */
export type HoverSource = 'hover' | 'tap' | 'keyboard'
export type HoverState =
  | { kind: 'idle' }
  | { kind: 'pending-open'; pill: string }
  | { kind: 'open'; pill: string; source: HoverSource }
  /** A hover list that the pointer has left: still shown, going in CLOSE_DELAY unless the pointer comes back. */
  | { kind: 'pending-close'; pill: string }
/** Where the pointer is: on a badge, on the open list (or the way between), or elsewhere. */
/** `near`: within a hand's overshoot of the list on bare chart (not on a person): it gets NEAR_DELAY, not CLOSE_DELAY. */
/** A pointer reading, for the speed rule: where (px) and when (ms, any clock that is the same for every reading). */
export interface Sample { x: number; y: number; t: number }
export type Zone = { kind: 'pill'; pill: string } | { kind: 'list' } | { kind: 'near' } | { kind: 'away' }

/** A mouse resting on a badge this long opens its list: a mouse crossing the chart does not flash one open. */
export const OPEN_DELAY = 450
/** With a list already open, a mouse resting on a neighbouring badge this long moves the list there. */
export const SWITCH_DELAY = 150
/** A list that went as the mouse left it: for this long the next badge opens as quickly as a switch. */
export const WARM_MS = 400
/** Faster than this (px per ms) over the last SWEEP_WINDOW ms is a sweep across the chart, not aiming at a badge. */
export const SWEEP_SPEED = 0.3
export const SWEEP_WINDOW = 80
/** Off the badge and the list for this long, the list goes. */
export const CLOSE_DELAY = 120
/** A mouse that overshoots the list by a few pixels over bare chart gets this long to come back. */
export const NEAR_DELAY = 450
/** After a list is closed, its badge does not open it again under a mouse at rest for this long. */
export const BLOCK_MS = 500

export const IDLE: HoverState = { kind: 'idle' }

export interface MarkerHover {
  state(): HoverState
  /** The pointer moved to `zone`. Only a mouse (or pen) takes the hover way; touch is ignored. */
  pointer(zone: Zone, pointerType?: string, sample?: Sample): void
  /** A tap on a badge: the list stays. By a mouse (`mouse`) it opens at once and goes when the mouse goes. */
  tap(pill: string, mouse?: boolean): void
  /** The keyboard reached a badge: the list stays while it has the focus. */
  key(pill: string): void
  /** The focus left a badge: a keyboard list goes. */
  blur(pill: string): void
  /** Closed from outside: a tap elsewhere, Escape, ✕, a wheel turn. `quiet`: nothing opens by hover for that many ms. `refocus`: the keyboard badge is not reopened as the focus comes back to it. */
  close(opts?: { quiet?: number; refocus?: boolean }): void
  dispose(): void
}

/** `free`: asked as a wait ends, whether nothing else is open: a list that opens by itself closes nothing a person opened. */
export function createMarkerHover(onChange: (state: HoverState, previous: HoverState) => void, free: () => boolean = () => true): MarkerHover {
  let state: HoverState = IDLE
  let timer: ReturnType<typeof setTimeout> | undefined
  /** The badge that was just closed and may not open by hover until the pointer has been off it. */
  let blocked: string | null = null
  let blockTimer: ReturnType<typeof setTimeout> | undefined
  let quietTimer: ReturnType<typeof setTimeout> | undefined
  let quiet = false
  /** The badge that took the focus back after a close: the focus does not reopen its list. */
  let refocused: string | null = null
  /** The delay the pending close is running on. */
  let closing = 0
  /** The badge a running timer will open (a first open or a switch), if any. */
  let waiting: string | null = null
  let samples: Sample[] = []
  /** Until when a mouse on its way from one list to another badge is still switching. */
  let warm = 0
  let quick = false

  const set = (next: HoverState) => {
    const previous = state
    state = next
    if (previous !== next) onChange(next, previous)
  }
  const stop = () => { clearTimeout(timer); timer = undefined; waiting = null }
  const arm = (pill: string, delay: number) => {
    stop(); waiting = pill
    timer = setTimeout(() => {
      timer = undefined; waiting = null
      if ((state.kind === 'pending-open' && state.pill === pill) || (state.kind === 'open' && state.source === 'hover')) set(free() ? { kind: 'open', pill, source: 'hover' } : IDLE)
    }, delay)
  }
  const sweeping = (s?: Sample) => {
    if (!s) return false
    samples.push(s)
    samples = samples.filter((o) => s.t - o.t <= SWEEP_WINDOW)
    const first = samples[0]
    const dt = s.t - first.t
    return dt > 0 && Math.hypot(s.x - first.x, s.y - first.y) / dt > SWEEP_SPEED
  }
  const unblock = () => { blocked = null; clearTimeout(blockTimer) }
  const block = (pill: string) => { blocked = pill; clearTimeout(blockTimer); blockTimer = setTimeout(() => { blocked = null }, BLOCK_MS) }
  const same = (a: HoverState, kind: HoverState['kind'], pill: string) => a.kind === kind && 'pill' in a && a.pill === pill

  return {
    state: () => state,
    pointer(zone, pointerType = 'mouse', sample) {
      if (pointerType === 'touch') return
      const fast = sweeping(sample)
      if (blocked && !(zone.kind === 'pill' && zone.pill === blocked)) unblock()
      // A list opened by a tap or the keyboard does not follow the mouse.
      if (state.kind === 'open' && state.source !== 'hover') return
      if (zone.kind === 'pill') {
        const pill = zone.pill
        if (quiet || blocked === pill) { stop(); if (state.kind === 'pending-open') set(IDLE); return }
        if (same(state, 'open', pill)) { stop(); return }
        if (same(state, 'pending-close', pill)) { stop(); set({ kind: 'open', pill, source: 'hover' }); return }
        const switching = state.kind === 'open' || state.kind === 'pending-close' || (waiting === pill ? quick : Date.now() < warm)
        quick = switching
        const delay = switching ? SWITCH_DELAY : OPEN_DELAY
        // Already waiting for this badge: only a sweep starts the wait again.
        if (waiting === pill) { if (fast) arm(pill, delay); return }
        if (state.kind !== 'open') { stop(); set({ kind: 'pending-open', pill }) }
        arm(pill, delay)
        return
      }
      if (zone.kind === 'list') {
        if (state.kind === 'pending-close') { stop(); set({ kind: 'open', pill: state.pill, source: 'hover' }) }
        else if (state.kind === 'open') stop()
        return
      }
      // Away or near: the list goes after the delay; `away` shortens a wait that `near` began.
      const delay = zone.kind === 'near' ? NEAR_DELAY : CLOSE_DELAY
      if (state.kind === 'pending-open') { stop(); set(IDLE) }
      else if (state.kind === 'open' || (state.kind === 'pending-close' && delay < closing)) {
        const pill = state.pill
        stop()
        closing = delay
        if (state.kind === 'open') set({ kind: 'pending-close', pill })
        timer = setTimeout(() => { timer = undefined; if (state.kind === 'pending-close') { warm = Date.now() + WARM_MS; set(IDLE) } }, delay)
      }
    },
    tap(pill, mouse) {
      stop(); unblock(); refocused = null
      const source = mouse ? 'hover' : 'tap'
      set(state.kind === 'open' && state.pill === pill && state.source === source ? state : { kind: 'open', pill, source })
    },
    key(pill) {
      if (refocused === pill) return
      stop()
      if (state.kind === 'open' && state.pill === pill) return
      set({ kind: 'open', pill, source: 'keyboard' })
    },
    blur(pill) {
      if (refocused === pill) refocused = null
      if (state.kind === 'open' && state.pill === pill && state.source === 'keyboard') set(IDLE)
    },
    close(opts) {
      stop()
      if ('pill' in state) {
        block(state.pill)
        if (opts?.refocus) refocused = state.pill
      }
      if (opts?.quiet) { quiet = true; clearTimeout(quietTimer); quietTimer = setTimeout(() => { quiet = false }, opts.quiet) }
      set(IDLE)
    },
    dispose() { stop(); clearTimeout(blockTimer); clearTimeout(quietTimer) },
  }
}
