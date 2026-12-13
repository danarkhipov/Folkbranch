import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * What a list says when it has nothing: one sentence (`title`), optionally what to do about it (`description`), an icon and one
 * button. In a list it is plain text under the heading (`align="start"`); in a picker or a panel that is all empty it sits in the
 * middle (`align="center"`).
 */
export function EmptyState({ title, description, icon, action, align = 'start', className }: { title: ReactNode; description?: ReactNode; icon?: ReactNode; action?: ReactNode; align?: 'start' | 'center'; className?: string }) {
  return (
    <div data-kit="empty-state" className={cn('flex flex-col gap-1.5 text-sm text-ink-soft', align === 'center' ? 'items-center px-3 py-6 text-center' : 'items-start', className)}>
      {icon && <span className="text-ink-faint [&>svg]:size-5" aria-hidden>{icon}</span>}
      <p className="text-pretty">{title}</p>
      {description && <p className="text-xs leading-snug text-pretty text-ink-faint">{description}</p>}
      {action}
    </div>
  )
}
