'use client'
import { CardRow, CardRowMain } from '@/components/ui/card-row'
import { lazyPart } from './lazy'
import { FRAMES } from './window-frames'
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, useApp } from '@/lib/client'
import { lifeYearsShort, personName } from '@/lib/types'
import { ScopeNote } from './scope-note'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { qk } from '@/lib/query-keys'
import { NoAnswer, unanswered } from '@/components/ui/no-answer'

const MergeDialog = lazyPart(() => import('./merge-dialog').then((m) => m.MergeDialog), { rank: 17, name: 'merge', frame: FRAMES.merge })

/** Cards that may be one person. Only a person decides: nothing here merges by itself. */
export function SameList() {
  const { t, byId, inView } = useApp()
  const qc = useQueryClient()
  const asked = useQuery({ queryKey: qk.duplicates, queryFn: () => api<{ a: string; b: string; why: string[] }[]>('duplicates') })
  const all = asked.data ?? []
  const data = inView ? all.filter((d) => inView.has(d.a) || inView.has(d.b)) : all
  const [pair, setPair] = useState<{ a: string; b: string } | null>(null)
  const person = (id: string) => { const p = byId.get(id); return p ? [personName(p) || t('Untitled'), lifeYearsShort(p)].join(', ') : '' }
  /** The fuller card stays by default. */
  const fuller = (a: string, b: string) => { const n = (id: string) => Object.values(byId.get(id) ?? {}).filter((v) => (Array.isArray(v) ? v.length : !!v)).length; return n(a) >= n(b) ? { a, b } : { a: b, b: a } }
  return (
    <div className="flex-1 overflow-auto px-1.5 pb-2">
      <ScopeNote />
      {unanswered(asked) ? <NoAnswer query={asked} className="px-2" /> : !data.length && <EmptyState className="px-2" title={t('No similar people found')} />}
      {data.map((d) => (
        <div key={`${d.a}.${d.b}`} className="rounded-md px-2 py-1.5 text-sm flex flex-col gap-0.5">
          <span className="font-medium break-anywhere">{person(d.a)}</span>
          <span className="font-medium break-anywhere">{person(d.b)}</span>
          {d.why.length > 0 && <span className="text-xs text-ink-soft">{t('Same')}: {d.why.map(t).join(', ')}</span>}
          <span className="mt-0.5 flex flex-wrap gap-1.5">
            <Button variant="secondary" size="xs" onClick={() => setPair(fuller(d.a, d.b))}>{t('Compare')}</Button>
            <Button variant="bar" size="xs" onClick={async () => { await api('duplicates/dismiss', { json: { a: d.a, b: d.b } }); qc.invalidateQueries({ queryKey: qk.duplicates }) }}>{t('Different people')}</Button>
          </span>
        </div>
      ))}
      {pair && <MergeDialog a={pair.a} b={pair.b} onClose={() => { setPair(null); qc.invalidateQueries({ queryKey: qk.duplicates }) }} />}
    </div>
  )
}

const MISSING: Record<string, string> = { birthDate: 'Date of birth', birthPlace: 'birthplace', deathDate: 'Date of death', deathPlace: 'place of death', secondParent: 'second parent (a brother or sister through the same parent has one recorded)', parents: 'parents', sex: 'sex' }

/** People whose record is unfinished, those with conflicting versions first. */
export function GapsList() {
  const { t, byId, focus, inView } = useApp()
  const asked = useQuery({ queryKey: qk.gaps, queryFn: () => api<{ id: string; missing: string[]; unsourced: number; conflicts: string[] }[]>('gaps') })
  const all = asked.data ?? []
  const data = inView ? all.filter((r) => inView.has(r.id)) : all
  return (
    <div className="flex-1 overflow-auto px-1.5 pb-2">
      <ScopeNote />
      {unanswered(asked) ? <NoAnswer query={asked} className="px-2" /> : !data.length && <p className="px-2 text-sm text-ink-soft">{t('Everything is filled in')}</p>}
      {data.map((r) => {
        const p = byId.get(r.id)
        if (!p) return null
        return (
          <CardRow key={r.id} as="div" density="sm">
            <CardRowMain onClick={() => focus(r.id, { center: true })} title={personName(p) || t('Untitled')} meta={<>
              {r.conflicts.length > 0 && <span className="block text-xs text-destructive">{t('Versions differ')}: {r.conflicts.length}</span>}
              {r.missing.length > 0 && <span className="block text-xs text-ink-soft">{t('Not given')}: {r.missing.map((k) => t(MISSING[k])).join(', ')}</span>}
              {r.unsourced > 0 && <span className="block text-xs text-ink-soft">{t('No sources')}: {r.unsourced}</span>}
            </>} />
          </CardRow>
        )
      })}
    </div>
  )
}
