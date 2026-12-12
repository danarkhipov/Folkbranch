'use client'
import { Button } from '@/components/ui/button'
// The pieces both lists of the card's Genogram tab are made of: a section's heading with its +, the button an empty
// section is, and years with their doubt. Shared by the markers (genogram.tsx) and the relationships (genogram-ties.tsx).
import { useId, type ReactNode } from 'react'
import { Plus } from 'lucide-react'
import type { Marker } from '@/lib/types'

/** A section's heading in the tab: its name, and its + at the right; it stays at the top while its rows scroll past. */
export function GenoHeading({ id, title, children }: { id: string; title: string; children?: ReactNode }) {
  return (
    <div className="geno-head sticky -top-3 z-[2] -mx-1 -mt-3 mb-1 flex min-h-9 pt-3 items-center gap-2 bg-[#fffdf8] px-1">
      <h3 id={id} className="min-w-0 flex-1 break-anywhere font-serif text-[15px] font-medium text-ink">{title}</h3>
      {children}
    </div>
  )
}

/** An empty section: one button that adds the first, with a few words on what goes there. */
export function EmptyAdd({ label, hint, open, onClick }: { label: string; hint: string; open: boolean; onClick: () => void }) {
  const id = useId()
  return (
    <Button variant="bare" type="button" className="geno-empty flex min-h-11 w-full items-center gap-2.5 rounded-lg border border-dashed border-input px-3 py-2 text-left hover:border-ink-faint hover:bg-muted" aria-label={label} aria-describedby={id} aria-haspopup="dialog" aria-expanded={open} onClick={onClick}>
      <Plus size={16} className="flex-none text-ink-soft" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-ink">{label}</span>
        <span id={id} className="block break-anywhere text-xs text-ink-soft">{hint}</span>
      </span>
    </Button>
  )
}

/** Years as written, with a question mark when the date is only assumed. */
export const yearsWithDoubt = (years: string, certainty: Marker['certainty']) => (years && certainty === 'assumed' ? `${years} ?` : years)
