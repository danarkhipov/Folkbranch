'use client'
import type { ComponentProps, ReactNode } from 'react'
import { RadioGroup } from 'radix-ui'
import { cn } from '@/lib/utils'

/**
 * Choices that need a sentence each: a card with a name and what it means, one of them on (an AI service, a date format, who sees
 * the map, what to do with an imported tree). A radio group: the arrow keys move and pick, Tab goes in and out once.
 *
 *   <ChoiceGroup label="Date format" value={v} onChange={set} columns={2}>
 *     <ChoiceCard value="iso" title="2024-03-01" description="Year first" />
 *   </ChoiceGroup>
 */
export function ChoiceGroup({ label, value, onChange, columns = 2, className, children, ...rest }: Omit<ComponentProps<typeof RadioGroup.Root>, 'onChange' | 'dir' | 'value' | 'onValueChange' | 'defaultValue'> & {
  label: string
  value: string
  onChange: (value: string) => void
  /** Cards in a row on a wide container; one on a narrow one. */
  columns?: 1 | 2 | 3
  children: ReactNode
}) {
  return (
    <RadioGroup.Root data-kit="choice-group" aria-label={label} value={value} onValueChange={onChange} className={cn('grid gap-2', columns === 2 && '@md:grid-cols-2', columns === 3 && '@md:grid-cols-3 sm:grid-cols-3', className)} {...rest}>
      {children}
    </RadioGroup.Root>
  )
}

export function ChoiceCard({ value, title, description, danger, className, children, ...rest }: Omit<ComponentProps<'button'>, 'title' | 'value'> & {
  value: string
  title: ReactNode
  description?: ReactNode
  /** A choice that destroys something: its name is red. */
  danger?: boolean
}) {
  return (
    <RadioGroup.Item value={value} data-kit="choice-card" className={cn('flex min-h-11 min-w-0 flex-col items-start gap-0.5 rounded-lg border border-border p-2.5 text-left transition-colors hover:border-ink-faint disabled:opacity-50 data-[state=checked]:border-ink data-[state=checked]:bg-white', danger && 'text-destructive', className)} {...rest}>
      <b className="font-medium break-anywhere">{title}</b>
      {description && <span className="text-xs leading-snug text-pretty text-ink-soft">{description}</span>}
      {children}
    </RadioGroup.Item>
  )
}
