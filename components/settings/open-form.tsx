'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CloseButton } from '@/components/ui/icon-button'

/** A form that waits behind its button, so a page of lists stays a page of lists. The keyboard goes into it as it opens, and back to the button as it closes. */
export function OpenForm({ label, icon: Icon, children }: { label: string; icon: LucideIcon; children: ReactNode }) {
  const [open, setOpen] = useState<boolean | null>(null)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { if (open) box.current?.focus() }, [open])
  if (!open) return <Button type="button" variant="secondary" className="self-start" aria-expanded={false} autoFocus={open === false} onClick={() => setOpen(true)}><Icon /> {label}</Button>
  return (
    <div ref={box} data-settings-form tabIndex={-1} role="group" aria-label={label} className="flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-white p-3 outline-none">
      <div className="flex items-start gap-2">
        <h4 className="min-w-0 flex-1 self-center font-medium wrap-break-word">{label}</h4>
        <CloseButton data-settings-cancel onClick={() => setOpen(false)} />
      </div>
      {children}
    </div>
  )
}
