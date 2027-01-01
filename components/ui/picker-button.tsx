'use client'
// The box that shows what is chosen, and the trigger of a picker that is not a list of options. Apart from the Select
// (select.tsx), which brings the list and its search: a screen that only needs the box does not load them.
import { type ComponentProps } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useFieldProps } from './field'

/**
 * One look for everything that shows a chosen value and opens a list: a box like a field (`md`, `sm`) or bare text with a
 * chevron (`quiet`, inside a line of text). Under a finger all three are one and the same box: 44 px tall, 16 px words, the
 * chevron at the end (globals.css, "Under a finger a select is one box").
 */
export const LOOK = {
  md: 'h-(--h-md) w-full rounded-lg border border-input bg-white pl-3 pr-2.5 text-sm text-ink aria-invalid:border-destructive',
  sm: 'h-(--h-sm) w-full rounded-md border border-input bg-white pl-2 pr-1.5 text-xs text-ink aria-invalid:border-destructive',
  quiet: 'pick min-h-6 max-w-full min-w-0 rounded-md pl-1 pr-0.5 text-xs text-ink-soft hover:bg-muted hover:text-ink',
}
export const LOOK_NAME = { md: 'field', sm: 'small', quiet: 'quiet' } as const
export const TRIGGER = 'select-box inline-flex min-w-0 items-center justify-between gap-1.5 text-left disabled:opacity-50 data-[placeholder]:text-ink-faint'
export type Size = 'md' | 'sm' | 'quiet'

/** The trigger of any picker that is not a list of options (a person, a kind, a place): a button that looks like the Select's box, with the chevron. Give it the chosen value as children. */
export function PickerButton({ size = 'md', open, className, children, ref, ...props }: ComponentProps<'button'> & { size?: Size; /** Given, the button is a combobox: it says whether its list is open. */ open?: boolean }) {
  const a11y = useFieldProps({ 'aria-describedby': props['aria-describedby'], 'aria-invalid': props['aria-invalid'] })
  return (
    <button type="button" data-kit="picker" data-look={LOOK_NAME[size]} ref={ref} {...(open === undefined ? {} : { role: 'combobox', 'aria-expanded': open, 'aria-haspopup': 'listbox' as const })} className={cn(TRIGGER, LOOK[size], className)} {...props} {...a11y}>
      <span className="flex min-w-0 flex-1 items-center gap-2 break-anywhere">{children}</span>
      <ChevronDown size={size === 'md' ? 15 : 12} className="flex-none text-ink-soft" aria-hidden />
    </button>
  )
}
