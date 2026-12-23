'use client'
import type { ReactNode } from 'react'
import { Star } from 'lucide-react'
import { RadioGroup } from 'radix-ui'
import { cn } from '@/lib/utils'

export interface PictureOption<T extends string> { value: T; label: string; picture: ReactNode; defaultLabel?: string }

/**
 * A few choices that are easier to see than to read: each a small picture with its name under it, one of them on (the shape of
 * a line, a colour, a frame). A radio group: one tab stop, the arrow keys move and pick. The pictures are decoration: the
 * name says it all.
 */
export function PictureChoice<T extends string>({ label, value, onChange, options, columns, className }: {
  /** The group's name for screen readers. */
  label: string
  /** Null: none of them is on. */
  value: T | null
  onChange: (value: T) => void
  options: readonly PictureOption<T>[]
  columns: 2 | 3 | 4
  className?: string
}) {
  return (
    <RadioGroup.Root data-kit="picture-choice" aria-label={label} value={value ?? ''} onValueChange={(v) => onChange(v as T)} className={cn('grid gap-1.5', columns === 2 && 'grid-cols-2', columns === 3 && 'grid-cols-3', columns === 4 && 'grid-cols-4', className)}>
      {options.map((o) => (
        <RadioGroup.Item key={o.value} value={o.value} data-choice={o.value} aria-description={o.defaultLabel} className="relative flex min-h-11 min-w-0 flex-col items-center justify-end gap-1 rounded-lg border border-border bg-background p-1 text-center text-xs leading-tight text-ink-soft transition-colors hover:border-ink-faint hover:text-ink data-[state=checked]:border-ink data-[state=checked]:text-ink data-[state=checked]:shadow-[inset_0_0_0_1px_var(--ink)]">
          {o.defaultLabel && <span title={o.defaultLabel} data-default aria-hidden className="absolute top-0.5 left-0.5 rounded-full bg-background p-0.5 text-[var(--accent)]"><Star size={12} fill="currentColor" /></span>}
          <span aria-hidden className="flex w-full flex-1 items-center justify-center overflow-hidden rounded-md">{o.picture}</span>
          <span className="max-w-full pb-0.5 break-anywhere">{o.label}</span>
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  )
}
