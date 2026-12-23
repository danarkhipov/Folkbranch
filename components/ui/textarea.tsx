'use client'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'
import { useFieldProps } from './field'

const BOXED = 'kit-field w-full min-w-0 rounded-control border border-input bg-white px-3 py-2 text-sm text-ink placeholder:text-ink-faint disabled:opacity-50 aria-invalid:border-destructive'
export const textareaClass = BOXED

/**
 * The one multi-line field: the same frame as Input. `prose` is long free text (a story, a message): the browser may check its
 * spelling; everything else is a short note and is left alone. `grow` makes it as tall as its text. `variant="inline"` is the
 * frameless text of the card (the same `.inline-input` as Input).
 */
function Textarea({ className, variant = 'boxed', invalid, prose, grow, ...props }: ComponentProps<'textarea'> & { variant?: 'boxed' | 'inline'; invalid?: boolean; prose?: boolean; grow?: boolean }) {
  const a11y = useFieldProps({ 'aria-describedby': props['aria-describedby'], 'aria-invalid': invalid ? true : props['aria-invalid'] })
  return (
    <textarea
      data-slot="textarea"
      data-kit="textarea"
      data-prose={prose ? '' : undefined}
      className={cn(variant === 'inline' ? 'inline-input' : cn(BOXED, 'min-h-16', grow && 'field-sizing-content resize-none'), className)}
      autoCorrect={prose ? undefined : 'off'}
      spellCheck={prose ? true : false}
      {...props}
      {...a11y}
    />
  )
}

export { Textarea }
