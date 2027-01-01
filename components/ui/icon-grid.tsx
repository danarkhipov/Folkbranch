'use client'
import * as React from 'react'
import { Check } from 'lucide-react'
import { cn } from '@/lib/utils'
import { IconButton } from '@/components/ui/icon-button'
import { radioKeys } from '@/components/ui/radio-keys'

/**
 * A grid of icons or colours to choose one from (the marker's icon, a page's icon, a marker's colour): a radio group of
 * square kit IconButtons. An icon cell is the kit's large control (44 px); a colour cell its medium one (36, 44 under a finger); the chosen one is filled ink (an
 * icon) or ringed (a colour). Arrow keys move the choice; the caller gives one cell the Tab stop.
 *
 *   <IconGrid label={t('Icon')}>
 *     <IconGridItem label="star" selected={…} tabStop={…} onClick={…}><Icon/></IconGridItem>
 *   </IconGrid>
 */
export function IconGrid({ label, className, children, ...rest }: Omit<React.HTMLAttributes<HTMLDivElement>, 'role' | 'aria-label'> & { label: string }) {
  return (
    <div role="radiogroup" aria-label={label} onKeyDown={radioKeys} data-kit="icon-grid" className={cn('grid max-h-48 grid-cols-[repeat(auto-fill,minmax(40px,1fr))] gap-1 overflow-y-auto rounded-lg border border-border bg-white p-1', className)} {...rest}>
      {children}
    </div>
  )
}

type CellProps = Omit<React.ComponentProps<typeof IconButton>, 'action' | 'aria-label' | 'role' | 'aria-checked' | 'tabIndex' | 'pressed'> & {
  label: string
  selected: boolean
  /** This cell is the group's one Tab stop. */
  tabStop: boolean
}

export function IconGridItem({ label, selected, tabStop, className, children, ...rest }: CellProps) {
  return (
    <IconButton size="lg" role="radio" aria-checked={selected} tabIndex={tabStop ? 0 : -1} aria-label={label} title={label}
      className={cn('justify-self-center text-ink-soft hover:bg-muted hover:text-ink', selected && 'bg-ink text-white hover:bg-ink hover:text-white', className)} {...rest}>
      {children}
    </IconButton>
  )
}

/** A colour to choose: a round cell in the colour's own tint, a check and a ring when chosen. `tint` is the colour (`bg`, `fg`). */
export function ColorSwatch({ label, tint, selected, tabStop, className, style, ...rest }: Omit<CellProps, 'children'> & { tint: { bg: string; fg: string } }) {
  return (
    <IconButton size="md" role="radio" aria-checked={selected} tabIndex={tabStop ? 0 : -1} aria-label={label} title={label}
      className={cn('rounded-full border-2 hover:opacity-80', selected && 'ring-2 ring-ink ring-offset-2 ring-offset-paper', className)}
      style={{ background: tint.bg, borderColor: tint.fg, color: tint.fg, ...style }} {...rest}>
      {selected && <Check size={16} strokeWidth={3} aria-hidden />}
    </IconButton>
  )
}
