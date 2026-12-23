// How the chart looks on this screen (turned over, which branch is shown, which groups, which branches are folded) is this
// screen's own, not the archive's: it is in no history, so Ctrl+Z needs a small list of its own. It holds only what was done
// since the last change to the archive (a write, an undo): the key then takes back the look first, and never a change to the
// archive the person did before it without being told. After a write or an undo it is empty, so the key goes on to the archive.

interface Step { label: string; undo: () => void; redo: () => void }
// Until the next archive write the last drag can start reverting before its history id arrives.
let drag: (() => Promise<void>) | undefined
export function rememberDrag(undo: typeof drag) { drag = undo }
export function lastDrag() { return drag }

const past: Step[] = []
const future: Step[] = []

/** The look of the chart was changed by hand: `undo` puts it back, `redo` makes it again. */
export function recordView(label: string, undo: () => void, redo: () => void) {
  past.push({ label, undo, redo })
  if (past.length > 50) past.shift()
  future.length = 0
}

/** The archive was changed or a change was taken back: whatever look was changed before it is left as it is. */
export function archiveTouched() {
  drag = undefined
  past.length = 0
  future.length = 0
}

/** Takes back (or brings back) the newest change to the look, and says which one; null when there is none to take. */
export function takeView(redo: boolean): string | null {
  const step = redo ? future.pop() : past.pop()
  if (!step) return null
  if (redo) { step.redo(); past.push(step) } else { step.undo(); future.push(step) }
  return step.label
}

/** For the Undo and Redo buttons: whether the look has a step to take. */
export const hasView = (redo: boolean) => (redo ? future : past).length > 0
