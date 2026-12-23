'use client'
import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { closeFloatsFor, knowFloat, makeFloat, openFloat, type Float } from '@/lib/floats'

/** The floating thing the code is drawn inside of: what opens from here is its child (lib/floats.ts). */
const Around = createContext<Float | null>(null)

/**
 * A floating thing that is one at a time with the others. Put `data-float={float.id}` on its parts and draw what opens
 * from it inside `<FloatScope node={float}>`.
 */
export function useFloat(open: boolean, close: () => void, { name, inside, underWindow }: Pick<Float, 'name' | 'inside' | 'underWindow'> = {}) {
  const parent = useContext(Around)
  const id = useId()
  const [float] = useState(() => makeFloat(id, { parent, close, inside }, { name, underWindow }))
  useEffect(() => { float.set({ parent, close, inside }) })
  useEffect(() => knowFloat(float), [float])
  useEffect(() => (open ? openFloat(float) : undefined), [open, float])
  return float
}

export function FloatScope({ node, children }: { node: Float; children: ReactNode }) {
  return <Around.Provider value={node}>{children}</Around.Provider>
}

/** The mark of the parts of whatever floating thing the code is drawn inside of. */
export const useFloatId = () => useContext(Around)?.id

/**
 * Put inside a window's box. A window closes what floats over the page behind it (a question, `ask`, leaves it: it is
 * about what is open), keeps what it was opened from, and a press in its box counts as inside that.
 */
export function WindowFloat({ ask }: { ask?: boolean }) {
  const parent = useContext(Around)
  const id = useId()
  const mark = useRef<HTMLSpanElement>(null)
  const [float] = useState(() => makeFloat(id, { parent, close: () => {} }))
  useEffect(() => { float.set({ parent, close: () => {} }) })
  useEffect(() => {
    const box = mark.current?.parentElement
    if (box) box.dataset.float = id
    if (!ask) closeFloatsFor(parent)
    return knowFloat(float)
  }, [float, id, ask]) // eslint-disable-line react-hooks/exhaustive-deps
  return <span ref={mark} hidden />
}

/** `open`, held here when no one else holds it, so that the others can close it. */
export function useOpenState(open: boolean | undefined, defaultOpen: boolean | undefined, onOpenChange?: (open: boolean) => void) {
  const [own, setOwn] = useState(defaultOpen ?? false)
  return [open ?? own, (next: boolean) => { setOwn(next); onOpenChange?.(next) }] as const
}
