// How the chart looks on this screen (turned over, which branch is shown, which groups, which branches are folded) is this
// screen's own, not the archive's: it is in no history, so Ctrl+Z needs a small list of its own. It holds only what was done
// since the last change to the archive (a write, an undo): the key then takes back the look first, and never a change to the
// archive the person did before it without being told. After a write or an undo it is empty, so the key goes on to the archive.
// Only what changes the archive counts: saving a setting, saying which card is open or a refused write leave the look's list.

interface Step { label: string; undo: () => void; redo: () => void; at: number }
let steps = 0
// Until the next archive write the last drag can start reverting before its history id arrives.
let drag: (() => Promise<void>) | undefined
export function rememberDrag(undo: typeof drag) { drag = undo }
export function lastDrag() { return drag }

const past: Step[] = []
const future: Step[] = []

/** The look of the chart was changed by hand: `undo` puts it back, `redo` makes it again. */
export function recordView(label: string, undo: () => void, redo: () => void) {
  past.push({ label, undo, redo, at: ++steps })
  if (past.length > 50) past.shift()
  future.length = 0
}

/** Where the list stands now: taken before a write is sent, so that what is changed while it is on its way stays. */
export const viewMark = () => steps

/** The archive was changed or a change was taken back: whatever look was changed before it (before `mark`) is left as it is. */
export function archiveTouched(mark = steps) {
  drag = undefined
  for (const list of [past, future]) list.splice(0, list.length, ...list.filter((s) => s.at > mark))
}

/** Takes back (or brings back) the newest change to the look, and says which one; null when there is none to take. */
export function takeView(redo: boolean): string | null {
  const step = redo ? future.pop() : past.pop()
  if (!step) return null
  if (redo) { step.redo(); past.push(step) } else { step.undo(); future.push(step) }
  return step.label
}

