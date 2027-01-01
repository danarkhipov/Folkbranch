'use client'
// The chronicle's front page on a wide screen: a column on the left of the map that reads like a newspaper for the
// year shown. It follows the clock; between entries it says so and offers the nearest before and after. Folded, it is
// a small tab. The missing-people chip uses the panel's left clearance and the tab's height.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useAppAtLeast } from '@/lib/app-box'
import { EyeOff, List } from 'lucide-react'
import { useWords } from '@/lib/client'
import { activeIn, around, byStanding, formatSpan, pickText, type Entry, type Shape } from '@/lib/chronicle'
import { ChronicleArticle, type ArticleActions, type ChronicleShow } from './chronicle-card'
import { CloseButton, IconButton } from '@/components/ui/icon-button'
import { useEscape } from '@/components/hooks/use-escape'
import { Button } from '@/components/ui/button'
import { ActionButton } from '@/components/ui/action-button'
import { Row, RowMain, RowMeta } from '@/components/ui/card-row'

/** Below this width the page and the person card do not both fit: the page folds while the card is open. */

export interface ChroniclePageProps {
  entries: Entry[]
  shapes: Map<string, Shape>
  /** The whole year shown. */
  year: number
  status: 'loading' | 'error' | 'ready'
  owner: boolean
  /** The person card is open on the right. */
  personCard: boolean
  sideOpen: boolean
  /** An entry to bring into view, asked by the bar's chip; `n` counts the asks, so the same entry can be asked again. */
  open: boolean
  onClose: () => void
  onAdd: () => void
  /** Go to an entry: the moment moves to its start. */
  onJump: (e: Entry) => void
  /** The page failed to load and the tab was pressed: ask again. */
  onRetry: () => void
  actions: ArticleActions
  /** For the owner: who sees the chronicle (changed under Settings > Map). */
  show?: ChronicleShow
}

export function ChroniclePage({ entries, shapes, year, status, owner, personCard, sideOpen, open: wanted, onClose, onAdd, onJump, onRetry, actions, show }: ChroniclePageProps) {
  const { t, lang, archiveLang, dates } = useWords()
  const both = useAppAtLeast(1360)
  const wide = useAppAtLeast(1100)
  const [listing, setListing] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)

  // Not there at all: a reader with nothing to read. While loading, only someone who left it open sees it at once.
  const absent = sideOpen || (status === 'ready' && !entries.length && !owner)
  const folded = personCard && !both
  const open = !absent && wanted && !folded

  // Keep the missing-people chip clear of the chronicle.
  useLayoutEffect(() => {
    const root = document.documentElement.style
    root.setProperty('--map-left', open && wide ? '372px' : '0px')
    root.setProperty('--chronicle-tab', !absent && !open && wide ? '44px' : '0px')
  }, [open, absent, wide])
  useEffect(() => () => { const root = document.documentElement.style; root.removeProperty('--map-left'); root.removeProperty('--chronicle-tab') }, [])

  // The chip asked for an entry: the page opens (and leaves the list of all entries), then brings its article into view.
  // Close the list first, then the panel; an editor dialog handles its own Escape.
  useEscape((e) => {
    e.preventDefault()
    if (listing) setListing(false)
    else onClose()
  }, { enabled: open, ignoreHandled: true, unlessOpen: '[role="dialog"]' })

  if (!open) return null
  const active = activeIn(entries, year).sort(byStanding)
  const { before, after } = around(entries, year)
  const title = (e: Entry) => pickText(e.title, lang, archiveLang)
  const jumpLabel = (e: Entry) => `${Math.floor(e.fromYear)} · ${title(e)}`
  // While only the owner sees it, the tab and the masthead say so, so a draft is never taken for something shared.
  const draft = owner && show === 'owner' && <><EyeOff size={12} className="chronicle-draft" aria-hidden /><span className="sr-only"> {t('Readers and people with a link do not see entries.')}</span></>

  const jump = (e: Entry) => { setListing(false); if (scroller.current) scroller.current.scrollTop = 0; onJump(e) }
  return (
    <aside id="chronicle-panel" className="chronicle float" aria-label={t('Chronicle')}>
      <header className="chronicle-mast">
        <span className="chronicle-label inline-flex shrink-0 items-center whitespace-nowrap">{t('Chronicle')}{draft}</span>
        <div className="chronicle-toolbar" role="group" aria-label={t('Chronicle')}>
          <IconButton action="previous" className="rtl:[&_svg]:-scale-x-100" disabled={!before} aria-label={before ? `${t('Previous event')}: ${jumpLabel(before)}` : t('Previous event')} title={before ? jumpLabel(before) : t('Previous event')} onClick={() => before && jump(before)} />
          <IconButton action="next" className="rtl:[&_svg]:-scale-x-100" disabled={!after} aria-label={after ? `${t('Next event')}: ${jumpLabel(after)}` : t('Next event')} title={after ? jumpLabel(after) : t('Next event')} onClick={() => after && jump(after)} />
          <Button variant="bar" size="sm" leading={List} className="h-auto min-h-(--h-sm) min-w-0 shrink whitespace-normal py-1 text-start leading-tight" on={listing} aria-pressed={listing} disabled={!entries.length} onClick={() => { setListing(!listing); scroller.current?.scrollTo(0, 0) }}>{t('All entries')}</Button>
          {owner && <IconButton action="add" aria-label={t('Add chronicle entry')} onClick={onAdd} />}
        </div>
        <CloseButton onClick={onClose} />
      </header>
      <div ref={scroller} className="chronicle-scroll">
        {status === 'loading' ? (
          <div className="chronicle-loading" aria-hidden><i style={{ width: '80%' }} /><i style={{ width: '100%' }} /><i style={{ width: '60%' }} /></div>
        ) : status === 'error' ? (
          <ActionButton action="retry" variant="secondary" className="w-full" onClick={onRetry}>{t('Try again')}</ActionButton>
        ) : !entries.length ? (
          <p className="chronicle-empty">{t('No entries yet. Use + to add one.')}</p>
        ) : listing ? (
          <ul className="flex flex-col gap-0.5" aria-label={t('All entries')}>
            {[...entries].sort((a, b) => a.fromYear - b.fromYear || a.key.localeCompare(b.key)).map((e) => (
              <Row key={e.key} density="sm" selected={active.includes(e)}>
                <RowMain lines={1} aria-current={active.includes(e) || undefined} onClick={() => jump(e)} title={title(e)} meta={<RowMeta>{formatSpan(e.from, e.to, lang, dates.format)}</RowMeta>} />
              </Row>
            ))}
          </ul>
        ) : active.length ? (
          active.map((e, i) => <ChronicleArticle key={e.key} entry={e} shape={shapes.get(e.key)} short={i > 0} actions={actions} />)
        ) : (
          <p className="chronicle-empty">{t('Nothing in the chronicle for this year.')}</p>
        )}
      </div>
    </aside>
  )
}
