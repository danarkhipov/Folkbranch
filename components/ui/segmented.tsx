'use client'
import { useRef, type ReactNode } from 'react'
import { RadioGroup } from 'radix-ui'
import { cn } from '@/lib/utils'
import { StripBox, useStrip } from './strip'

/** The one look of "pick one of a few" in a pill track: the track, and a segment that is on (white, raised) or off. Tabs uses the same. */
export const SEGMENT_TRACK = 'inline-flex items-center max-w-full gap-0.5 rounded-lg bg-muted p-0.5'
export const SEGMENT = 'inline-flex pt-[1.5px] h-(--h-xs) flex-none items-center justify-center gap-1.5 rounded-md border border-transparent px-2.5 text-sm font-medium whitespace-nowrap text-ink-soft transition-colors hover:text-ink disabled:pointer-events-none disabled:opacity-50 data-[state=checked]:bg-white data-[state=checked]:text-ink data-[state=checked]:shadow-sm data-[state=active]:bg-white data-[state=active]:text-ink data-[state=active]:shadow-sm focus-visible:-outline-offset-2 [&_svg]:size-4 [&_svg]:shrink-0'

export interface SegmentedOption<T extends string> { value: T; label: ReactNode; icon?: ReactNode; title?: string; disabled?: boolean }

/**
 * A few choices shown at once, one of them on: a view switcher, a kind, a sex, a way to save. One click picks; the arrow keys move
 * and pick (a radio group: one tab stop). `iconOnly` shows the icon alone (give the options a `title`, it is their name too).
 * Someone who may not change it (`disabled`) sees the chosen words, not a row of dead buttons.
 */
export function Segmented<T extends string>({ value, onChange, options, label, iconOnly, disabled, wrap, scroll, fill, dense, className, id }: {
  value: T
  onChange: (value: T) => void
  options: SegmentedOption<T>[]
  /** The group's name for screen readers. */
  label: string
  iconOnly?: boolean
  disabled?: boolean
  /** Words longer than the row may break onto a second line inside their segment. (Segments that do not fit always drop to a second row.) */
  wrap?: boolean
  /** One line that scrolls instead of a second row (components/ui/strip.tsx): for more than four choices, or a head with no room below. */
  scroll?: boolean
  /** The segments share the whole width. */
  fill?: boolean
  /** Small words and little padding, for a narrow column of settings. */
  dense?: boolean
  className?: string
  id?: string
}) {
  const row = useRef<HTMLDivElement>(null)
  useStrip(row, value)
  if (disabled) return <span>{options.find((o) => o.value === value)?.label}</span>
  const group = (
    <RadioGroup.Root ref={row} data-kit="segmented" id={id} tabIndex={id ? -1 : undefined} aria-label={label} value={value} onValueChange={(v) => onChange(v as T)} orientation="horizontal" className={cn(SEGMENT_TRACK, scroll ? 'strip' : 'flex-wrap', fill && 'flex w-full', className)}>
      {options.map((o) => (
        <RadioGroup.Item key={o.value} value={o.value} disabled={o.disabled} title={o.title}
          // Named by its own words: the app's hints (ui/hints.tsx) would otherwise make a title its name on hover.
          aria-label={iconOnly ? o.title : o.title && typeof o.label === 'string' ? o.label : undefined} className={cn(SEGMENT, fill && 'flex-auto', wrap && 'h-auto min-h-(--h-xs) max-w-full min-w-0 flex-initial whitespace-normal pt-[4.75px] pb-[3.25px] text-left pointer-coarse:min-h-11', iconOnly && 'pt-0 px-2 pointer-coarse:min-w-11', dense && 'gap-1 px-1.5 text-xs', dense && iconOnly && 'pointer-coarse:min-w-10')}>
          {o.icon}
          {!iconOnly && o.label}
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  )
  return scroll ? <StripBox row={row}>{group}</StripBox> : group
}
