'use client'
// Drawing a relationship line between the two: the kind, the way it points and its details. Split from link-panel.tsx.
import { useId, useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { useApp } from '@/lib/client'
import type { TieKind } from '@/lib/genogram-ties'
import { fitWay, tieWays, type TieWay } from '@/lib/tie-edit'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { MarkerDetailFields, rangeBlocks, type DetailValue } from './marker-detail-fields'
import { TieSwatch, useTieKinds, useTieWords, useTieWrites } from './tie-controls'
import { TieKindPicker } from './genogram-ties'
import { shortName } from './link-panel-shared'

/** The kinds shown as chips before "More": the ones people reach for most; the rest are one press away. */
export const QUICK_TIES = ['close', 'love', 'distant', 'cut-off', 'conflict', 'rivalry', 'emotional-support', 'care']

export function LinesSection({ a, b, anyLiving, writes, busy, setBusy, onClose }: {
  a: string; b: string; anyLiving: boolean; writes: ReturnType<typeof useTieWrites>; busy: boolean; setBusy: (busy: boolean) => void; onClose: () => void
}) {
  const { t, byId } = useApp()
  const { kinds } = useTieKinds()
  const words = useTieWords()
  const pa = byId.get(a), pb = byId.get(b)
  const short = (p: typeof pa, o: typeof pa) => shortName(p, o, t)
  const offered = kinds.filter((k) => !k.hidden)
  const quick = QUICK_TIES.map((id) => offered.find((k) => k.id === id)).filter((k): k is TieKind => !!k)
  const [more, setMore] = useState(false)
  const [details, setDetails] = useState(false)
  const [detail, setDetail] = useState<DetailValue>({})
  const [pending, setPending] = useState<TieKind | null>(null)
  const start = Math.max(0, ...[pa, pb].map((p) => parseInt((p?.birthDate || String(p?.birthYear ?? '')).match(/\d{3,4}/)?.[0] ?? '', 10) || 0)) || undefined
  const hintId = useId()
  const rangeBad = rangeBlocks(detail)
  const addTie = async (k: TieKind, way: TieWay) => {
    if (busy || rangeBad) return
    if (k.id === 'other' && !detail.note?.trim()) { setDetails(true); return }
    setBusy(true)
    const body = Object.fromEntries(Object.entries(detail).flatMap(([f, v]) => { const s = (v ?? '').trim(); return s ? [[f, s]] : [] }))
    const done = await writes.add({ aId: a, bId: b, kind: k.id, direction: fitWay(way, k.direction), ...body })
    setBusy(false)
    if (done) onClose()
  }
  const pickKind = (k: TieKind) => { if (tieWays(k.direction).length) setPending(k); else void addTie(k, 'mutual') }
  const wayLabel = (w: TieWay) => (w === 'mutual' ? t('Both ways') : w === 'forward' ? `${short(pa, pb)} → ${short(pb, pa)}` : `${short(pb, pa)} → ${short(pa, pb)}`)

  return (

      <section aria-label={t('Add a relationship line')} className="flex flex-col gap-1.5 border-t border-border pt-2.5">
        <h3 className="text-xs font-medium text-ink-soft" id="lp-tie">{t('Add a relationship line')}</h3>
        <p className="text-xs leading-snug text-ink-soft">{t('Draw a line showing how they get on: close, tense, distant…')}</p>
        <div role="group" aria-labelledby="lp-tie" className="flex flex-wrap gap-2">
          {quick.map((k) => (
            <Chip size="md" key={k.id} selected={pending?.id === k.id} disabled={busy || rangeBad} aria-describedby={rangeBad ? hintId : undefined} onClick={() => pickKind(k)} title={words.description(k)}>
              <TieSwatch kind={k} width={20} height={8} className={pending?.id === k.id ? 'brightness-200' : undefined} />
              <span className="break-anywhere">{words.label(k)}</span>
            </Chip>
          ))}
          <Chip size="md" selected={more} aria-expanded={more} onClick={() => setMore((v) => !v)}>
            {more ? t('Fewer kinds') : t('More kinds…')}
            {more ? <ChevronUp size={13} aria-hidden /> : <ChevronDown size={13} aria-hidden />}
          </Chip>
        </div>
        {pending && (
          <div role="group" aria-label={t('Direction')} className="flex flex-col gap-1.5 rounded-lg bg-muted p-2">
            <span className="text-xs text-ink-soft">{t('Which way?')} · {words.label(pending)}</span>
            <div className="flex flex-wrap gap-2">
              {tieWays(pending.direction).map((w) => <Chip size="md" key={w} disabled={busy || rangeBad} aria-describedby={rangeBad ? hintId : undefined} onClick={() => void addTie(pending, w)}><span className="break-anywhere">{wayLabel(w)}</span></Chip>)}
            </div>
          </div>
        )}
        {more && <TieKindPicker value="" anyLiving={anyLiving} onPick={pickKind} />}
        <Button variant="ghost" size="xs" className="self-start gap-1 px-1 font-normal text-ink-soft hover:text-ink" aria-expanded={details} onClick={() => setDetails((v) => !v)}>
          {details ? <ChevronUp size={13} aria-hidden /> : <ChevronDown size={13} aria-hidden />}{t('Details…')}
        </Button>
        {details && (
          <div className="flex flex-col gap-2.5">
            <MarkerDetailFields value={detail} start={start} set={(patch) => setDetail((d) => ({ ...d, ...patch }))} commit={() => {}} hintId={hintId} byDefault={false} hiddenNote={t('Readers and people with a view link do not see this relationship.')} />
            <p className="text-xs text-ink-soft">{t('The details are saved with the line you choose above.')}</p>
          </div>
        )}
      </section>
  )
}
