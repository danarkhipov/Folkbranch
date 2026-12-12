import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

export const inputClass = 'h-(--h-md) w-full min-w-0 rounded-lg border border-input bg-white px-3 text-sm text-ink placeholder:text-ink-faint disabled:opacity-50'

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn(inputClass, className)} autoCorrect="off" {...props} />
}
