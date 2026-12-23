/**
 * One floating thing at a time: popovers, menus, dropdowns and the app's own small cards over the chart. Opening one
 * closes the others; a press anywhere outside closes it, on pointer down, and the press still does its own work, so one
 * press on another badge or button opens that one at once; opening a panel, a card or a window closes them all.
 *
 * A thing opened from inside another (a choice list in a popover) is its child: it keeps its parents open. Each thing
 * marks its own parts with `data-float="<id>"` (components/ui/float.tsx), which is how a press is known to be inside.
 */
export interface Float {
  id: string
  parent: Float | null
  close: () => void
  name?: string
  /** A press on `target` belongs to this one, besides its `data-float` parts (the badge it grew from, the line it is about). */
  inside?: (target: Element) => boolean
  /** Stays under a window opened from it, which is about it (the bar of a chosen line and its editor). */
  underWindow?: boolean
  /** The others closed it (not its own button or Escape): it must not pull the focus back to where it came from. */
  dismissed?: boolean
}

type Parts = Pick<Float, 'parent' | 'close' | 'inside'>

/** A float as a component holds it: the same object for its whole life, told of each render's parts (`setFloat`). */
export function makeFloat(id: string, { parent, close, inside }: Parts, kind: Pick<Float, 'name' | 'underWindow'> = {}) {
  let now: Parts = { parent, close, inside }
  const float: Float & { set: (parts: Parts) => void } = {
    id, ...kind, dismissed: false,
    get parent() { return now.parent },
    close: () => { float.dismissed = true; now.close() },
    inside: (target) => !!now.inside?.(target),
    set: (parts) => { now = parts },
  }
  return float
}

const open = new Set<Float>()
const known = new Map<string, Float>()

const chain = (float: Float | null) => {
  const out = new Set<Float>()
  for (let f = float; f; f = f.parent) out.add(f)
  return out
}

function closeAllBut(keep: (float: Float) => boolean) {
  for (const float of [...open]) {
    if (keep(float)) continue
    open.delete(float)
    float.close()
  }
}

/** Closes what is open: a panel, a card or a window is opening. */
export const closeFloats = () => closeAllBut(() => false)

/** A window is opening as part of `at`: closes what is not around it. */
export const closeFloatsFor = (at: Float | null) => { const around = chain(at); closeAllBut((f) => around.has(f) || !!f.underWindow) }

/** Something that opens by itself (a list under a resting mouse) asks first whether anything else is open. */
export const otherFloatOpen = (name: string) => [...open].some((f) => f.name !== name)

function press(e: PointerEvent) {
  if (!open.size) return
  const target = e.target as Element | null
  if (!target || typeof target.closest !== 'function') return
  // A list that holds the whole page (a modal choice list) takes the press for itself: it lands on the page, not on
  // what is under the finger, and the list closes alone.
  if ((target === document.documentElement || target === document.body) && document.body.style.pointerEvents === 'none') return
  const keep = chain(known.get(target.closest<HTMLElement>('[data-float]')?.dataset.float ?? '') ?? null)
  for (const float of open) if (float.inside?.(target)) for (const f of chain(float)) keep.add(f)
  closeAllBut((f) => keep.has(f))
}

let listening = false

/** Makes `float` one a press can be inside of, open or not. */
export function knowFloat(float: Float) {
  known.set(float.id, float)
  return () => { if (known.get(float.id) === float) known.delete(float.id) }
}

/** `float` has opened: the others close, but for those it was opened from and those opened from it. */
export function openFloat(float: Float) {
  if (!listening && typeof window !== 'undefined') { window.addEventListener('pointerdown', press, true); listening = true }
  float.dismissed = false
  const around = chain(float)
  closeAllBut((other) => around.has(other) || chain(other).has(float))
  open.add(float)
  return () => { open.delete(float) }
}
