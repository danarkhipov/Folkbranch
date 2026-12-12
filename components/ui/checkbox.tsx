import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

/** The kit's native checkbox and radio: the browser's own control (keyboard, forms, screen readers) in the app's ink colour, one size. */
const BOX = 'size-4 flex-none cursor-pointer accent-(--ink) disabled:cursor-default disabled:opacity-50'

export function Checkbox({ className, ...props }: Omit<ComponentProps<'input'>, 'type'>) {
  return <input type="checkbox" data-kit="checkbox" className={cn(BOX, className)} {...props} />
}

export function Radio({ className, ...props }: Omit<ComponentProps<'input'>, 'type'>) {
  return <input type="radio" data-kit="radio" className={cn(BOX, className)} {...props} />
}
