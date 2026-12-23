'use client'
import type { ComponentProps, ReactNode } from 'react'
import { Check } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useFieldProps } from './field'

/** The kit's native checkbox and radio: the browser's own control (keyboard, forms, screen readers) in the app's ink colour, one size. */
const BOX = 'size-4 flex-none cursor-pointer accent-(--ink) disabled:cursor-default disabled:opacity-50'

export function Checkbox({ className, ...props }: Omit<ComponentProps<'input'>, 'type'>) {
  const a11y = useFieldProps({ 'aria-describedby': props['aria-describedby'], 'aria-invalid': props['aria-invalid'] })
  return <input type="checkbox" data-kit="checkbox" className={cn(BOX, className)} {...props} {...a11y} />
}

export function Radio({ className, ...props }: Omit<ComponentProps<'input'>, 'type'>) {
  return <input type="radio" data-kit="radio" className={cn(BOX, className)} {...props} />
}

/**
 * A tick box and its words on one line: one control of the choice, name beside it, an optional second line under the name.
 * `kind="radio"` is one of several (give them one `name`), `checkbox` is a yes or no. The whole line is the target.
 * `align="start"` keeps the box on the first line of a long text.
 */
export function CheckRow({ kind = 'checkbox', label, description, align = 'center', className, ...props }: Omit<ComponentProps<'input'>, 'type' | 'size'> & {
  kind?: 'checkbox' | 'radio'
  label: ReactNode
  description?: ReactNode
  align?: 'center' | 'start'
}) {
  const Box = kind === 'radio' ? Radio : Checkbox
  return (
    <label data-kit="check-row" className={cn('flex min-w-0 gap-2 pointer-coarse:min-h-11', align === 'start' ? 'items-start' : 'items-center', props.disabled ? 'opacity-50' : 'cursor-pointer', className)}>
      <Box {...props} className={cn(align === 'start' && 'mt-0.5')} />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="min-w-0 text-ink">{label}</span>
        {description && <span className="text-xs leading-snug text-ink-soft">{description}</span>}
      </span>
    </label>
  )
}

/** The drawn tick box of a row that is itself the checkbox (a button with role="checkbox": the map's and the chart's kinds, the marker list). Not a control: the row is. */
export function CheckMark({ checked, muted, className }: { checked: boolean; /** Ticked and fixed (already there). */ muted?: boolean; className?: string }) {
  return (
    <span data-kit="check-mark" aria-hidden className={cn('grid size-5 flex-none place-items-center rounded border', muted ? 'border-input bg-muted text-ink-soft' : checked ? 'border-ink bg-ink text-white' : 'border-input bg-white', className)}>
      {(checked || muted) && <Check size={13} strokeWidth={3} />}
    </span>
  )
}
