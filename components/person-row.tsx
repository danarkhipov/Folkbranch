'use client'
import type { ReactNode } from 'react'
import { useWords } from '@/lib/client'
import { lifeYears, lifeYearsShort, personName, type Person } from '@/lib/types'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Mini } from './person-mini'

/**
 * A person in a list in a dialog or a drop-down: face, name, years. The one row of the app's pickers and searches, so they
 * look alike. Only years are shown and the name takes the room (it wraps to a second line before it is cut); the title
 * carries the whole name and the full dates. `children` are lines under the name (what a search found).
 */
export function PersonRow({ person, name, size = 24, className, children, onClick, trail }: { person: Person; name?: ReactNode; size?: number; className?: string; children?: ReactNode; onClick?: () => void; trail?: ReactNode }) {
  const { t, dates } = useWords()
  const label = personName(person) || t('Untitled')
  const years = lifeYearsShort(person)
  const full = lifeYears(person, '?', undefined, dates)
  const row = (
    <span className={cn('flex min-w-0 flex-1 gap-2', children ? 'items-start' : 'items-center', !onClick && className)} title={[label, full].filter(Boolean).join(', ')} data-person-row>
      <Mini person={person} size={size} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className="min-w-0 flex-1 line-clamp-2 leading-snug break-words [overflow-wrap:anywhere]" data-row-name>{name ?? label}</span>
          {years && <span className="flex-none whitespace-nowrap text-xs tabular-nums text-ink-faint" data-row-years>{years}</span>}
        </span>
        {children}
      </span>
    </span>
  )
  // A row that opens the person: the same row inside a button, so the lists of faces (a map card, a review, a quick add) look alike.
  if (!onClick) return row
  return (
    <Button type="button" variant="bare" data-kit="person-row" className={cn('flex min-h-(--h-md) w-full min-w-0 items-center gap-2 rounded-control px-2 py-1 text-left hover:bg-muted focus-visible:bg-muted pointer-coarse:min-h-(--h-touch)', className)} onClick={onClick}>
      {row}{trail}
    </Button>
  )
}
