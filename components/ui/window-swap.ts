// A window's frame stands on the screen while its file comes, and the window itself then takes its place: it must not
// appear a second time. The dialog asks here whether a frame is up as it is drawn (components/ui/window-skeleton.tsx).
import { createContext, useEffect } from 'react'

/** Nested lazy content can arrive long after the window frame gave up its mark. */
export const FromWindowFrame = createContext(false)

let up = 0

/** Says a frame is up while its caller is drawn. Let go two frames late: the window's portal is drawn after the frame is gone. */
export function useFrameUp() {
  useEffect(() => {
    up++
    return () => { requestAnimationFrame(() => requestAnimationFrame(() => { up-- })) }
  }, [])
}

export const frameUp = () => up > 0

const holding = new Set<() => void>()

/** A frame that holds the focus says how it gives it back. */
export function holdsFocus(give: () => void) {
  holding.add(give)
  return () => { holding.delete(give) }
}

/** Before the window is first drawn: the focus goes back to what opened it, so the window finds it there and returns it on closing. */
export const handFocusBack = () => holding.forEach((give) => give())
