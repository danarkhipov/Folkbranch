'use client'
import { useLayoutEffect, useRef, useState } from 'react'
import { usePhone } from './hooks/use-phone'

/**
 * The name in the card's head keeps to two lines, so the tabs under the head stand at one height on every card. A longer
 * one is cut with an ellipsis, has the whole name as its tooltip, and opens whole over the card while it is in use: a press
 * on it, or the keyboard in one of its fields.
 */
export function CardName({ full, short, readOnly, children }: { full: string; /** On a phone, what stands for a name that does not fit: without the patronymic, so the surname is not the part that is cut. */ short?: string; readOnly: boolean; children: React.ReactNode }) {
  const flow = useRef<HTMLDivElement>(null)
  const [tall, setTall] = useState(false)
  // Without a name there are only the words of its empty fields: nothing to cut.
  const clipped = tall && !!full
  const phone = usePhone()
  // Before the first frame: a long name is never drawn cut one way and then another.
  useLayoutEffect(() => {
    const el = flow.current
    if (!el) return
    const read = () => setTall(el.offsetHeight > parseFloat(getComputedStyle(el).lineHeight) * 2 + 4)
    read()
    const sizes = new ResizeObserver(read)
    sizes.observe(el)
    return () => sizes.disconnect()
  }, [])
  return (
    <div className="pch-name" data-clipped={clipped || undefined} title={clipped ? full : undefined} tabIndex={clipped && readOnly ? 0 : undefined}>
      <div className="pch-name-box">
        <div ref={flow} className="pch-name-text flex flex-wrap items-baseline gap-x-1.5">{children}</div>
      </div>
      {/* While nobody is in the name, a cut one is shown as running text, which ends in an ellipsis where the two lines end.
          The fields stay under it, so a press or the keyboard lands in them and the name opens whole. */}
      {clipped && <div className="pch-name-short pch-name-text" aria-hidden="true">{(phone && short) || full}</div>}
    </div>
  )
}
