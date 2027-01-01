'use client'
// What is between the two already: the family link and the relationship lines. Split from link-panel.tsx.
import { useApp } from '@/lib/client'
import { requestCardTab } from '@/lib/card-tab'
import { tieYears } from '@/lib/genogram-ties'
import { tieHiddenFromReaders, wayFrom } from '@/lib/tie-edit'
import { unionEnd, type Tie } from '@/lib/types'
import { Button } from '@/components/ui/button'
import { DialogControl } from '@/components/ui/icon-button'
import { openTieEditor, TieSwatch, useTieKinds, useTieWords, useTieWrites } from './tie-controls'
import { shortName, type Direct } from './link-panel-shared'

export function AlreadyThere({ a, b, direct, ties, anyLiving, writes, onClose }: {
  a: string; b: string; direct: Direct; ties: Tie[]; anyLiving: boolean; writes: ReturnType<typeof useTieWrites>; onClose: () => void
}) {
  const app = useApp()
  const { t, canEdit, byId, family, lang } = app
  const { byId: kindById } = useTieKinds()
  const words = useTieWords()
  const pa = byId.get(a), pb = byId.get(b)
  const short = (p: typeof pa, o: typeof pa) => shortName(p, o, t)
  const kin = family.relation(a, b, lang)

  const kinLine = (() => {
    if (!direct && !kin) return null
    if (direct?.type === 'spouse') return t('Spouses')
    if (direct?.type === 'parent') return t('Parent and child')
    return kin ? kin.label.charAt(0).toLocaleUpperCase() + kin.label.slice(1) : null
  })()
  const kinNote = (() => {
    if (direct?.type === 'spouse') {
      const u = direct.union
      const end = unionEnd(u)
      const dates = [u.startDate, end ? (u.endDate && u.endDate !== '?' ? u.endDate : '') : ''].some(Boolean) ? `${u.startDate || '?'} – ${end ? (u.endDate && u.endDate !== '?' ? u.endDate : '?') : ''}`.trim() : ''
      return [u.kind === 'marriage' ? t('Marriage') : t('Unregistered'), end === 'divorced' ? t('divorced') : end === 'separated' ? t('separated') : end === 'widowed' ? t('widowed') : '', dates].filter(Boolean).join(' · ')
    }
    if (direct?.type === 'parent') {
      const parent = byId.get(direct.parent), child = byId.get(direct.child)
      const female = child?.sex === 'F'
      const kind = direct.kind === 'birth' ? '' : direct.kind === 'adopted' ? (female ? t('adopted') : t('adopted_masculine')) : direct.kind === 'foster' ? t('foster') : t('step')
      return [`${short(parent, child)} → ${short(child, parent)}`, kind].filter(Boolean).join(' · ')
    }
    return kin && !direct ? t('Not a direct link in the tree') : ''
  })()

  const tieRow = (tie: Tie) => {
    const k = kindById.get(tie.kind)
    const way = wayFrom(tie, a)
    const years = tieYears(tie)
    const label = k ? words.label(k) : t('Unknown relationship')
    const locked = canEdit && tieHiddenFromReaders(tie, k, anyLiving)
    return (
      <li key={tie.id} className="flex min-w-0 items-center gap-1">
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg bg-muted px-2 py-1 text-[13px]">
          <TieSwatch kind={k} way={way} width={26} height={9} />
          <span className="min-w-0 break-anywhere text-ink">{label}</span>
          <span className="text-xs text-ink-soft">{way === 'mutual' ? t('Both ways') : way === 'forward' ? `${short(pa, pb)} → ${short(pb, pa)}` : `${short(pb, pa)} → ${short(pa, pb)}`}{years ? ` · ${years}` : ''}</span>
          {locked && <span className="sr-only">{t('Seen only by editors')}</span>}
        </span>
        {canEdit && (
          <>
            <DialogControl action="edit" label={`${t('Change')}: ${label}`} onClick={() => { onClose(); openTieEditor({ tie, a }) }} />
            <DialogControl action="delete" label={`${t('Remove the relationship')}: ${label}`} className="hover:!text-destructive" onClick={() => void writes.remove(tie.id)} />
          </>
        )}
      </li>
    )
  }

  return (
    <section aria-label={t('Already there')} className="flex flex-col gap-1.5">
      <h3 className="text-xs font-medium text-ink-soft">{t('Family link')}</h3>
      {kinLine ? (
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
          <span className="break-anywhere font-medium text-ink">{kinLine}</span>
          {kinNote && <span className="break-anywhere text-xs text-ink-soft">{kinNote}</span>}
          {canEdit && direct && <Button type="button" variant="link" size="sm" className="ml-auto" onClick={() => { onClose(); app.focus(a, { center: false }); requestCardTab({ personId: a, tab: 'family' }) }}>{t('Change the family link')}</Button>}
        </div>
      ) : <p className="text-sm text-ink-soft">{t('They are not related in the tree yet.')}</p>}
      {kinLine && !direct && <p className="text-xs text-ink-soft">{t('They are related, but not by a direct link of the tree.')}</p>}
      {ties.length > 0 && (
        <>
          <h3 className="mt-1 text-xs font-medium text-ink-soft">{t('Relationship lines')}</h3>
          <ul className="flex flex-col gap-1">{ties.map(tieRow)}</ul>
        </>
      )}
      {!ties.length && <p className="text-xs text-ink-soft">{t('No relationship line between them yet.')}</p>}
    </section>
  )
}
