import type * as React from 'react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { CardRow, CardRowMain } from './card-row'

/** A whole settings screen: its sections, one under another. */
export function SettingsPage({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('flex min-w-0 flex-col gap-7 text-sm', className)} {...props} />
}

/** Fields side by side where there is room: by the width of what holds them (`card`), or of the screen. */
export function FieldGrid({ by = 'card', className, ...props }: React.ComponentProps<'div'> & { by?: 'card' | 'screen' }) {
  return <div className={cn(by === 'card' ? 'grid grid-cols-1 gap-3 @md:grid-cols-2' : 'grid grid-cols-2 gap-2 max-sm:grid-cols-1', className)} {...props} />
}

/** A line under a choice that says what it does. */
export function Hint({ className, ...props }: React.ComponentProps<'span'>) {
  return <span className={cn('block text-xs leading-snug text-ink-soft', className)} {...props} />
}

/** One block of a settings screen: what it is, then what can be done. */
export function Section({ title, description, danger, children }: { title: ReactNode; description?: ReactNode; danger?: boolean; children?: ReactNode }) {
  return (
    <section className={cn('flex min-w-0 flex-col gap-2.5', danger && 'rounded-lg border border-destructive/30 p-3')}>
      <div className="flex flex-col gap-0.5">
        <h3 className={cn('text-base font-medium', danger && 'text-destructive')}>{title}</h3>
        {description && <p className="text-xs leading-snug text-ink-soft">{description}</p>}
      </div>
      {children}
    </section>
  )
}

/**
 * A part that is folded until someone wants it: the heading is the button, the body opens under it. It is the browser's own
 * <details>: keyboard, find-in-page and the open state come for free. Give several the same `name` and opening one closes the
 * others. `level="section"` has a heading's size (`text-base`); `quiet` is a small grey line for fine print and expert options.
 */
export function Disclosure({ title, children, level = 'quiet', open, defaultOpen, name, onToggle, className }: { title: ReactNode; children: ReactNode; level?: 'section' | 'quiet'; open?: boolean; defaultOpen?: boolean; name?: string; onToggle?: (open: boolean) => void; className?: string }) {
  return (
    <details data-kit="disclosure" name={name} open={open ?? defaultOpen} onToggle={onToggle ? (e) => onToggle((e.currentTarget as HTMLDetailsElement).open) : undefined} className={cn('min-w-0', className)}>
      <summary className={cn('cursor-pointer select-none', level === 'section' ? 'min-h-6 text-base font-medium' : 'w-fit text-xs text-ink-soft')}>{title}</summary>
      {children}
    </details>
  )
}

/** A line of a list of the settings screens: the kit's card row, the name never squeezed by what stands beside it. */
export function ListRow({ title, meta, actions, dim }: { title: ReactNode; meta?: ReactNode; actions?: ReactNode; dim?: boolean }) {
  return (
    <CardRow as="div" actions={actions} actionsAlways wrap className={cn(dim && 'opacity-60')}>
      <CardRowMain as="div" lines="all" title={title} meta={meta && <span className="crow-meta wrap-break-word">{meta}</span>} />
    </CardRow>
  )
}

export function List({ children }: { children: ReactNode }) {
  return <div className="flex min-w-0 flex-col gap-1">{children}</div>
}
