'use client'
import type { ReactNode } from 'react'
import { Switch as Primitive } from 'radix-ui'
import { cn } from '@/lib/utils'

/** The track is drawn inside the button, which is taller under a finger: as the button's own clipped border its ends came out pinched.
 * The bare switch: on or off, takes effect at once. Name it with `aria-label` (or put it in a SwitchRow). */
export function Switch({ checked, onChange, disabled, className, 'aria-label': ariaLabel, title }: { checked: boolean; onChange: (on: boolean) => void; disabled?: boolean; className?: string; 'aria-label'?: string; title?: string }) {
  return (
    <Primitive.Root data-kit="switch" aria-label={ariaLabel} title={title ?? ariaLabel} checked={checked} disabled={disabled} onCheckedChange={onChange} className={cn("relative flex h-6 w-9 flex-none items-center rounded-full disabled:cursor-default pointer-coarse:h-11 before:absolute before:inset-x-0 before:top-1/2 before:h-5 before:-translate-y-1/2 before:rounded-full before:bg-input before:transition-colors before:content-[''] data-[state=checked]:before:bg-ink disabled:before:border disabled:before:border-ink-faint disabled:before:bg-transparent disabled:data-[state=checked]:before:bg-transparent", className)}>
      <Primitive.Thumb className="relative block size-4 translate-x-0.5 rounded-full bg-white shadow-sm transition-transform data-[state=checked]:translate-x-[18px] data-[disabled]:bg-ink-faint data-[disabled]:shadow-none" />
    </Primitive.Root>
  )
}

/** An on-off setting that takes effect at once: its name, what it does, the switch on the right.
 * One that cannot be turned is not faded: its words stay readable and only the switch is hollow. */
export function SwitchRow({ title, description, checked, disabled, onChange }: { title: ReactNode; description?: ReactNode; checked: boolean; disabled?: boolean; onChange: (on: boolean) => void }) {
  const name = typeof title === 'string' ? title : undefined
  return (
    // The words and the switch share one middle: with a finger the switch is 44 px tall, and a name pinned to the top of the row stood above it.
    <label className={cn('flex min-w-0 justify-between gap-4 py-1 pointer-coarse:min-h-11', description ? 'items-start pointer-coarse:items-center' : 'items-center', !disabled && 'cursor-pointer')}>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm text-ink">{title}</span>
        {description && <span className="text-xs leading-snug text-ink-soft">{description}</span>}
      </span>
      <Switch aria-label={name} checked={checked} disabled={disabled} onChange={onChange} className={description ? 'mt-0.5 pointer-coarse:mt-0' : undefined} />
    </label>
  )
}
