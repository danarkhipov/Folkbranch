'use client'
import type { ReactNode } from 'react'
import { CloseButton } from './icon-button'

/** Only for optional choices. An empty value can also mean unlimited access or no expiry. */
export function Resettable({ children, active, label, onReset }: {
  children: ReactNode; active: boolean; label: string; onReset: () => void
}) {
  return (
    <div className="flex min-w-0 items-center gap-1">
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      {active && <CloseButton action="clear" label={label} size="inline" className="size-7 shrink-0 text-ink-soft pointer-coarse:size-11 [&>svg]:size-3.5" onClick={e => {
        e.currentTarget.previousElementSibling?.querySelector('button')?.focus()
        onReset()
      }} />}
    </div>
  )
}
