'use client'
import { useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Check, Copy } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { api, useApp, useDates, refreshAfter } from '@/lib/client'
import { DASH } from '@/lib/dates-format'
import { layoutFamily, AVATAR_CY, CARD_H } from '@/lib/graph/layout'
import { parseFamilyText, parsedToGraph, planFamilyText, serializeFamilyText, type TextPlan } from '@/lib/textformat'
import { personName } from '@/lib/types'
import { PersonPicker } from './person-picker'
import { personSearchText } from '@/lib/person-search'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { copyText } from '@/lib/util/clipboard'
import { Notice } from '@/components/ui/notice'

export function MiniGraph({ text }: { text: string }) {
  const { rootsBelow } = useApp()
  const fmt = useDates()
  const layout = useMemo(() => {
    try {
      const g = parsedToGraph(parseFamilyText(text))
      return g.persons.length ? { g, l: layoutFamily(g, { rootsBelow }) } : null
    } catch {
      return null
    }
  }, [text, rootsBelow])
  if (!layout) return null
  const { g, l } = layout
  const b = l.bounds
  return (
    <svg viewBox={`${b.x - 10} ${b.y - 10} ${b.w + 20} ${b.h + 20}`} className="w-full h-full">
      {l.edges.map((e) => <path key={e.id} d={e.path} className={e.style === 'solid' ? 'line' : `line ${e.style}`} />)}
      {l.unions.map((u) => <path key={u.id} d={u.path} className="union" />)}
      {l.unions.map((u) => <circle key={u.id} cx={u.x} cy={u.y} r={4.5} className="dot" />)}
      {g.persons.map((p) => {
        const c = l.cards.get(p.id)
        if (!c) return null
        return (
          <g key={p.id}>
            <circle cx={c.x} cy={c.y + AVATAR_CY} r={26} fill="#e7dfcd" stroke="#fffdf8" strokeWidth={3} />
            <text x={c.x} y={c.y + CARD_H - 34} textAnchor="middle" className="font-serif" fontSize={14} fill="var(--ink)">{personName(p).slice(0, 22)}</text>
            <text x={c.x} y={c.y + CARD_H - 17} textAnchor="middle" fontSize={11} fill="var(--ink-soft)">{[p.birthDate, p.deathDate].filter(Boolean).map(fmt.date).join(DASH)}</text>
          </g>
        )
      })}
    </svg>
  )
}

/** What a text import will do, and the questions it needs answered first. */
export function PlanSummary({ plan, choices, onChoose }: { plan: TextPlan; choices: Record<string, string>; onChoose: (c: Record<string, string>) => void }) {
  const { t, byId } = useApp()
  return (
    <>
      {plan.errors.map((e, i) => <Notice key={i}>{t('Error on line')} {e.line}: {e.message}</Notice>)}
      {plan.ambiguous.map((a) => (
        <label key={a.ref} className="flex items-center gap-2 text-xs">
          <span className="text-rust">{t('Several matches')}: {a.name}</span>
          <PersonPicker size="sm" className="flex-1" aria-label={a.name} value={choices[a.ref] ?? ''} placeholder="—" onChange={(v) => onChoose({ ...choices, [a.ref]: v })} items={a.candidates.map((c) => ({ id: c.id, name: c.name, years: c.years, person: byId.get(c.id), search: `${c.name} ${c.years} ${byId.has(c.id) ? personSearchText(byId.get(c.id)!) : ''}` }))} extra={[{ id: 'new', label: t('New person') }]} />
        </label>
      ))}
      {!plan.ops.length && !plan.errors.length && !plan.ambiguous.length && <p className="text-xs text-ink-faint">{t('No changes')}</p>}
      {plan.creates.length > 0 && <p className="text-xs"><b className="font-medium">{t('To add')} ({plan.creates.length}):</b> {plan.creates.slice(0, 12).join(', ')}{plan.creates.length > 12 ? '…' : ''}</p>}
      {plan.updates.length > 0 && <p className="text-xs"><b className="font-medium">{t('To change')} ({plan.updates.length}):</b> {plan.updates.slice(0, 12).join(', ')}{plan.updates.length > 12 ? '…' : ''}</p>}
      {plan.relations > 0 && <p className="text-xs"><b className="font-medium">{t('Links_count')}:</b> +{plan.relations}</p>}
    </>
  )
}

/** The graph as editable text, with the result visible before anything is written. */
export function TextDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { t, graph, familyName, canEdit, confirm } = useApp()
  const qc = useQueryClient()
  const [original, setOriginal] = useState('')
  const [applying, setApplying] = useState(false)
  const [text, setText] = useState('')
  const [choices, setChoices] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (open) {
      const initial = serializeFamilyText(graph, familyName)
      setOriginal(initial)
      setText(initial)
      setChoices({})
      setError('')
    }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const plan = useMemo(() => planFamilyText(parseFamilyText(text), graph, choices), [text, graph, choices])
  const blocked = plan.errors.length > 0 || plan.ambiguous.length > 0 || !plan.ops.length
  return (
    <Dialog open={open} onOpenChange={async next => {
      if (applying) return
      if (!next && (text !== original || Object.keys(choices).length) && !await confirm(t('Discard unsaved changes?'), t('Discard'))) return
      onOpenChange(next)
    }}>
      <DialogContent size="text" className="h-[calc(var(--app-h)-64px)] flex flex-col gap-3">
        <DialogTitle>{t('The chart as text_view')}</DialogTitle>
        <div className="grid md:grid-cols-2 gap-3 flex-1 min-h-0">
          <Textarea aria-label={t('The chart as text_view')} value={text} readOnly={!canEdit || applying} onChange={(e) => setText(e.target.value)} className="min-h-0 h-full resize-none" />
          <div className="min-h-0 flex flex-col gap-2">
            <div className="flex-1 min-h-0 rounded-lg bg-paper border border-border overflow-hidden"><MiniGraph text={text} /></div>
            <div inert={applying} className="text-sm flex flex-col gap-1 max-h-[40%] overflow-auto">
              <PlanSummary plan={plan} choices={choices} onChoose={setChoices} />
            </div>
          </div>
        </div>
        {error && <Notice>{error}</Notice>}
        <div className="flex justify-end gap-2">
          <Button variant="bar" onClick={() => { void copyText(text); setCopied(true) }}>{copied ? <Check size={14} /> : <Copy size={14} />} {t(copied ? 'Copied' : 'Copy')}</Button>
          {canEdit && <Button variant="primary" disabled={blocked || applying} aria-busy={applying} onClick={async () => {
            setApplying(true)
            setError('')
            try {
              await api('text/import', { json: { text, resolutions: choices } })
              await refreshAfter(qc, ['family'])
              onOpenChange(false)
            } catch (e) {
              setError(String((e as Error).message))
            } finally { setApplying(false) }
          }}>{t('Apply')}</Button>}
        </div>
      </DialogContent>
    </Dialog>
  )
}
