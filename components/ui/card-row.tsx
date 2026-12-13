'use client'
import * as React from 'react'
import { cn } from '@/lib/utils'

/**
 * The one row of every list in the app that shows a thing as a card: a marker, a relationship, a story, a photo, a member, a
 * kind. A leading badge or avatar, a title, lines under it, and actions at the right. All of it is inside the card: the
 * hover, selected and keyboard-focus looks cover the whole row, the actions included. The look is the `.crow` rules in
 * globals.css, from tokens only; tests/card-rows.test.ts keeps ad-hoc copies out of the migrated files.
 *
 *   <CardRow actions={<DialogControl icon={Trash2} label=… />}>
 *     <CardRowMain lead={<RowBadge color={…}><Icon/></RowBadge>} title="Emigration" meta="1912–" onClick={…} />
 *   </CardRow>
 *
 * - `CardRow` is the frame (an `li` by default): hover / selected / disabled, density, the slot for `actions` (a fixed hit
 *   area, shown on hover and keyboard focus with a mouse, always under a finger). Other props (pointer and focus handlers
 *   for the chart highlight, data-*) go to the frame.
 * - `CardRowMain` is what is pressed (a button, or a div when it only shows): `lead`, `title`, `meta` (lines under it),
 *   `children` (more lines), `trail` (a mark at the right inside the pressed area: a check, a chevron). It forwards its ref and
 *   spreads its props, so a Radix trigger can be it (`<PopoverTrigger asChild><CardRowMain …/></PopoverTrigger>`).
 * - `RowBadge` is the round icon badge, the same everywhere: a tinted disc in the colour's own tint, or the neutral tint
 *   when the thing has no colour. `RowText` is a line of text that gives itself a tooltip only when it is cut off.
 * - A row never carries a `title` that repeats its visible text; the name for tools is the aria-label.
 */
export type RowDensity = 'sm' | 'md'

export interface CardRowProps extends Omit<React.HTMLAttributes<HTMLElement>, 'title'> {
  as?: 'li' | 'div'
  density?: RowDensity
  selected?: boolean
  disabled?: boolean
  /** Buttons at the right, inside the card; shown on hover or focus with a mouse, always on touch. */
  actions?: React.ReactNode
  /** Keep the actions in sight without hover (a row whose action is the point). */
  actionsAlways?: boolean
  /** Let the actions drop under the text when there is no room beside it (text buttons, selects). */
  wrap?: boolean
}

export const CardRow = React.forwardRef<HTMLElement, CardRowProps>(function CardRow(
  { as = 'li', density = 'md', selected, disabled, actions, actionsAlways, wrap, className, children, ...rest },
  ref,
) {
  const Tag = as as React.ElementType
  return (
    <Tag ref={ref} data-card-row="" data-density={density} data-selected={selected ? 'true' : undefined} data-disabled={disabled ? 'true' : undefined} data-actions={actionsAlways ? 'always' : undefined} data-wrap={wrap ? 'true' : undefined} className={cn('crow', className)} {...rest}>
      {children}
      {actions && <div className="crow-actions" data-card-row-actions="">{actions}</div>}
    </Tag>
  )
})

export interface CardRowMainProps extends Omit<React.HTMLAttributes<HTMLElement>, 'title'> {
  /** A button when it does something, a div when it only shows. */
  as?: 'button' | 'div' | 'label'
  lead?: React.ReactNode
  title: React.ReactNode
  /** The lines under the title. */
  meta?: React.ReactNode
  trail?: React.ReactNode
  /** Where the lead sits against the text: centred (one line) or at the top (a description under it). */
  align?: 'center' | 'start'
  /** The title's lines before it is cut: 2 by default; 'all' never cuts it. */
  lines?: 1 | 2 | 'all'
  disabled?: boolean
  type?: 'button' | 'submit'
  role?: string
}

export const CardRowMain = React.forwardRef<HTMLElement, CardRowMainProps>(function CardRowMain(
  { as = 'button', lead, title, meta, trail, align = 'center', lines = 2, className, children, ...rest },
  ref,
) {
  const Tag = as as React.ElementType
  return (
    <Tag ref={ref} {...(as === 'button' ? { type: 'button' } : {})} data-card-row-main="" data-align={align} className={cn('crow-main', className)} {...rest}>
      {lead}
      <span className="crow-text">
        <RowText className={cn('crow-title', lines === 1 ? 'line-clamp-1' : lines === 'all' ? '' : 'line-clamp-2')}>{title}</RowText>
        {meta}
        {children}
      </span>
      {trail}
    </Tag>
  )
})

/** A line under the title: parts joined by a faint dot, the note cut to one line. */
export function RowMeta({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn('crow-meta', className)}>{children}</span>
}

/**
 * A line of text in a row. When it is cut (clamped or truncated) its full text becomes its tooltip, set as the pointer
 * arrives; when all of it shows there is no `title` at all, so a tooltip never repeats what is already read.
 */
export function RowText({ children, className }: { children: React.ReactNode; className?: string }) {
  const fit = (e: React.SyntheticEvent<HTMLElement>) => {
    const el = e.currentTarget
    const cut = el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1
    if (cut) { if (!el.title) el.title = el.textContent ?? '' } else if (el.title) el.removeAttribute('title')
  }
  return <span className={cn('min-w-0 break-anywhere', className)} onPointerOverCapture={fit} onFocusCapture={fit}>{children}</span>
}

/** The round icon badge: a disc in the colour's tint (`bg`, `fg`, `border`), the neutral tint without one. */
export function RowBadge({ color, size = 28, className, children }: { color?: { bg: string; fg: string; border: string } | null; size?: number | string; className?: string; children?: React.ReactNode }) {
  const vars = { '--rb-size': typeof size === 'number' ? `${size}px` : size, ...(color ? { '--rb-bg': color.bg, '--rb-fg': color.fg, '--rb-bd': color.border } : {}) } as React.CSSProperties
  return <span aria-hidden className={cn('crow-badge', className)} style={vars}>{children}</span>
}

/** The kit's name for the row: `Row` (the frame), `RowMain` (what is pressed), `RowBadge` as the leading mark. `CardRow` and `CardRowMain` stay as the same components, so nothing that imports them changes. */
export { CardRow as Row, CardRowMain as RowMain }
