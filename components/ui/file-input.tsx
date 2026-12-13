import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

/**
 * The file chooser the app hides behind its own button: the button (a kit Button or IconButton) calls `ref.current?.click()`.
 * Hidden by default, because the platform's own chooser button cannot be styled; keep the aria-label, a screen reader still
 * reaches it. The one place a `<input type="file">` is written.
 */
export function FileInput({ className, ...props }: Omit<ComponentProps<'input'>, 'type'>) {
  return <input data-kit="file-input" type="file" className={cn('hidden', className)} {...props} />
}

/** A slider (a crop's zoom): the native range, drawn in the app's ink. */
export function Range({ className, ...props }: Omit<ComponentProps<'input'>, 'type'>) {
  return <input data-kit="range" type="range" className={cn('w-full accent-[var(--ink)]', className)} {...props} />
}
