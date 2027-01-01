'use client'
import { useHideLiving } from '@/lib/chart-layers'
import { CheckRow } from '@/components/ui/checkbox'
import { useMemo } from 'react'
import { useApp } from '@/lib/client'
import { lifeYearsShort, personName } from '@/lib/types'
import { personSearchText } from '@/lib/person-search'
import { Button } from '@/components/ui/button'
import { DialogControl } from '@/components/ui/icon-button'
import { DIALOG_BAR } from '@/components/ui/dialog'
import { PagedList } from '@/components/ui/paged-list'
import { lifespanRows } from '@/lib/graph/lifespans'
import './timeline.css'

export function Timeline() {
  const { view, viewInfo, t, focus, canEdit } = useApp()
  const [hideLiving, setHideLiving] = useHideLiving()
  const { rows, ticks, percent } = useMemo(() => lifespanRows(view.persons, hideLiving), [view.persons, hideLiving])
  const excluded = !rows.length && hideLiving && view.persons.some(p => !p.hidden && (p.birthYear || p.deathYear))
  return (
    <section className="family-page life-timeline" aria-label={t('Family timeline')}>
        <div className={DIALOG_BAR}>
          <h2 className="flex-1 font-serif font-semibold"><span className="sm:hidden">{t('Timeline')}</span><span className="max-sm:hidden">{t('Family timeline')}</span></h2>
          {rows.length > 0 && <DialogControl action="print" label={t('Print or save as PDF')} onClick={() => window.print()} />}
        </div>
        <div className="life-content min-h-0 overflow-y-auto overscroll-contain px-4 pb-4">
          {viewInfo && <p className="hidden print:block">{viewInfo.label}</p>}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-sm print:hidden">
            <span className="min-w-0 break-anywhere">{viewInfo?.label ?? t('The whole family_nominative')} · {rows.length}/{view.persons.length}</span>
            {viewInfo && <Button variant="link" size="sm" onClick={viewInfo.reset}>{t('Show the whole family')}</Button>}
            {canEdit && <CheckRow label={t('Hide living relatives')} checked={hideLiving} onChange={e => setHideLiving(e.target.checked)} />}
          </div>
          <p className="py-3 text-sm text-ink-soft">{rows.length ? t('A dot marks a known year. A line connects birth and death.') : excluded ? t('Everyone with a known year is hidden.') : t('No years yet. Years of birth and death written on the cards make this chart.')}</p>
          {!!rows.length && <>
            <div className="life-row sticky top-0 z-10 border-b bg-background py-2 text-xs tabular-nums text-ink-soft">
              <span>{t('People')} · {rows.length}</span>
              <div className="life-scale h-4">{ticks.map(year => <span key={year} style={{ left: percent(year) + '%' }}>{year}</span>)}</div>
            </div>
            <PagedList key={viewInfo?.label} items={rows} label={t('Search people')} placeholder={t('Search people')} text={row => personSearchText(row.person)} printAll className="divide-y divide-border">{({ person, start, end }) => (
              <Button key={person.id} variant="bare" className="life-row w-full py-2 text-left hover:bg-muted" onClick={() => focus(person.id, { center: false })}>
                <span className="flex min-w-0 flex-col">
                  <span className="text-sm font-medium break-anywhere">{personName(person) || t('Untitled')}</span>
                  <span className="text-xs text-ink-soft tabular-nums">{lifeYearsShort(person)}</span>
                </span>
                <span className="life-scale" aria-hidden>
                  {ticks.map(year => <i key={year} style={{ left: percent(year) + '%' }} />)}
                  <span className="lifespan" style={{ left: percent(start) + '%', width: (percent(end) - percent(start)) + '%' }} />
                </span>
              </Button>
            )}</PagedList>
          </>}
        </div>
    </section>
  )
}
