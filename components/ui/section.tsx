import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { CardRow, CardRowMain } from './card-row'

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

/** A line of a list of the settings screens: the kit's card row, the name never squeezed by what stands beside it. */
export function ListRow({ title, meta, actions, dim }: { title: ReactNode; meta?: ReactNode; actions?: ReactNode; dim?: boolean }) {
  return (
    <CardRow as="div" actions={actions} actionsAlways wrap className={cn(dim && 'opacity-60')}>
      <CardRowMain as="div" lines="all" title={title} meta={meta && <span className="crow-meta wrap-break-word">{meta}</span>} />
    </CardRow>
  )
}

export function List({ children }: { children: ReactNode }) {
  return <div className="flex min-w-0 flex-col gap-0.5">{children}</div>
}
