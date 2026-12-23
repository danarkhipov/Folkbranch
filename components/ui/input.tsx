'use client'
import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { useFieldProps } from './field'

/**
 * The one text field. Heights come from the control scale (`md` 36, `sm` 32; both 44 on a touch screen), the focus ring is the
 * app's one outline, and there is no line under the text. `variant="inline"` is the frameless text of a card that is edited in
 * place (it takes a frame from its hover and focus state, see .inline-input). Short text is not prose: no spell-check, no
 * autocorrect (long text uses Textarea, which spell-checks when it is `prose`).
 */
const SIZE = { md: 'h-(--h-md)', sm: 'h-(--h-sm)' }
const BOXED = 'w-full min-w-0 rounded-lg border border-input bg-white px-3 text-sm text-ink placeholder:text-ink-faint disabled:opacity-50 aria-invalid:border-destructive'
const PILL = 'h-(--h-xs) w-40 max-w-full min-w-0 rounded-full border border-dashed border-ink-faint bg-transparent px-2.5 text-xs text-ink placeholder:text-ink-faint focus:border-solid focus:border-ink pointer-coarse:h-(--h-touch)'
export const inputClass = cn(SIZE.md, BOXED)

export function Input({ className, size = 'md', variant = 'boxed', invalid, mono, leading, ...props }: Omit<ComponentProps<'input'>, 'size'> & {
  size?: keyof typeof SIZE
  /** `boxed` is the field; `inline` the frameless text of a card; `pill` a small dashed round box that takes a new tag ("+ label"). */
  variant?: 'boxed' | 'inline' | 'pill'
  invalid?: boolean
  mono?: boolean
  /** An icon inside the left edge (a search box). */
  leading?: ReactNode
}) {
  const a11y = useFieldProps({ 'aria-describedby': props['aria-describedby'], 'aria-invalid': invalid ? true : props['aria-invalid'] })
  const input = (
    <input
      data-kit="input"
      data-size={variant === 'boxed' ? size : undefined}
      className={cn(variant === 'inline' ? 'inline-input' : variant === 'pill' ? PILL : cn(SIZE[size], BOXED, leading && 'ps-8'), mono && 'font-mono', className)}
      autoCorrect="off"
      spellCheck={false}
      {...props}
      {...a11y}
    />
  )
  if (!leading) return input
  return (
    <span className="relative block min-w-0">
      <span className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-ink-faint [&>svg]:size-4" aria-hidden>{leading}</span>
      {input}
    </span>
  )
}
