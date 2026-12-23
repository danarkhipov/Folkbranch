'use client'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'
import { useFieldProps } from './field'

/**
 * The one text field. Heights come from the control scale (`md` 36, `sm` 32; both 44 on a touch screen), and there is no line under the text.
 * `variant="inline"` is the frameless text of a card that is edited in
 * place (it takes a frame from its hover and focus state, see .inline-input). Short text is not prose: no spell-check, no
 * autocorrect (long text uses Textarea, which spell-checks when it is `prose`).
 */
const SIZE = { md: 'h-(--h-md)', sm: 'h-(--h-sm)' }
const BOXED = 'kit-field w-full min-w-0 rounded-control border border-input bg-white px-3 text-sm text-ink placeholder:text-ink-faint disabled:opacity-50 aria-invalid:border-destructive'
const PILL = 'h-(--h-xs) w-40 max-w-full min-w-0 rounded-full border border-dashed border-ink-faint bg-transparent px-2.5 text-xs text-ink placeholder:text-ink-faint focus:border-solid focus:border-ink pointer-coarse:h-(--h-touch)'
export const inputClass = cn(SIZE.md, BOXED)

export function Input({ className, size = 'md', variant = 'boxed', invalid, mono, ...props }: Omit<ComponentProps<'input'>, 'size'> & {
  size?: keyof typeof SIZE
  /** `boxed` is the field; `inline` the frameless text of a card; `pill` a small dashed round box that takes a new tag ("+ label"). */
  variant?: 'boxed' | 'inline' | 'pill'
  invalid?: boolean
  mono?: boolean
}) {
  const a11y = useFieldProps({ 'aria-describedby': props['aria-describedby'], 'aria-invalid': invalid ? true : props['aria-invalid'] })
  return (
    <input
      data-kit="input"
      data-size={variant === 'boxed' ? size : undefined}
      className={cn(variant === 'inline' ? 'inline-input' : variant === 'pill' ? PILL : cn(SIZE[size], BOXED), mono && 'font-mono', className)}
      autoCorrect="off"
      spellCheck={false}
      {...props}
      {...a11y}
    />
  )
}
