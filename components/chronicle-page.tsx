'use client'
// The chronicle's front page on a wide screen: a column on the left of the map that reads like a newspaper for the
// year shown. It follows the clock; between entries it says so and offers the nearest before and after. Folded, it is
// a small tab. The missing-people chip uses the panel's left clearance and the tab's height.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { EyeOff, List, Plus, X } from 'lucide-react'
import { useApp } from '@/lib/client'
import { activeIn, around, byStanding, formatSpan, pickText, type Entry, type Shape } from '@/lib/chronicle'
import { ChronicleArticle, type ArticleActions, type ChronicleShow } from './chronicle-card'

/** Below this width the page and the person card do not both fit: the page folds while the card is open. */
const BOTH = '(min-width: 1360px)'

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
  const { t, lang, archiveLang } = useApp()
  const [both, setBoth] = useState(() => matchMedia(BOTH).matches)
  useEffect(() => {
    const q = matchMedia(BOTH), on = () => setBoth(q.matches)
    q.addEventListener('change', on)
    return () => q.removeEventListener('change', on)
  }, [])
  const [listing, setListing] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)

  // Not there at all: a reader with nothing to read. While loading, only someone who left it open sees it at once.
  const absent = sideOpen || (status === 'ready' && !entries.length && !owner)
  const folded = personCard && !both
  const open = !absent && wanted && !folded

  // Keep the missing-people chip clear of the chronicle.
  useLayoutEffect(() => {
    const root = document.documentElement.style
    root.setProperty('--map-left', open && matchMedia('(min-width: 1100px)').matches ? '372px' : '0px')
    root.setProperty('--chronicle-tab', !absent && !open && matchMedia('(min-width: 1100px)').matches ? '44px' : '0px')
  }, [open, absent])
  useEffect(() => () => { const root = document.documentElement.style; root.removeProperty('--map-left'); root.removeProperty('--chronicle-tab') }, [])

  // The chip asked for an entry: the page opens (and leaves the list of all entries), then brings its article into view.
  // Close the list first, then the panel; an editor dialog handles its own Escape.
  useEffect(() => {
    if (!open) return
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('[role="dialog"]')) return
      e.preventDefault()
      if (listing) setListing(false)
      else onClose()
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [listing, open, onClose])

  if (!open) return null
  const active = activeIn(entries, year).sort(byStanding)
  const { before, after } = around(entries, year)
  const title = (e: Entry) => pickText(e.title, lang, archiveLang)
  const jumpLabel = (e: Entry) => `${Math.floor(e.fromYear)} · ${title(e)}`
  // While only the owner sees it, the tab and the masthead say so, so a draft is never taken for something shared.
  const draft = owner && show === 'owner' && <><EyeOff size={12} className="chronicle-draft" aria-hidden /><span className="sr-only"> {t('You and editors using an agent token can see entries.')}</span></>

  const jump = (e: Entry) => { setListing(false); if (scroller.current) scroller.current.scrollTop = 0; onJump(e) }
  return (
    <aside id="chronicle-panel" className="chronicle float" aria-label={t('Chronicle')}>
      <header className="chronicle-mast">
        <span className="chronicle-label">{t('Chronicle')}{draft}</span>
        <div className="chronicle-toolbar" role="group" aria-label={t('Chronicle')}>
          <button type="button" className="chronicle-icon" disabled={!before} aria-label={before ? `${t('Previous event')}: ${jumpLabel(before)}` : t('Previous event')} title={before ? jumpLabel(before) : undefined} onClick={() => before && jump(before)}><span aria-hidden="true">←</span></button>
          <button type="button" className="chronicle-icon" disabled={!after} aria-label={after ? `${t('Next event')}: ${jumpLabel(after)}` : t('Next event')} title={after ? jumpLabel(after) : undefined} onClick={() => after && jump(after)}><span aria-hidden="true">→</span></button>
          <button type="button" className="chronicle-tool" aria-pressed={listing} disabled={!entries.length} onClick={() => { setListing(!listing); scroller.current?.scrollTo(0, 0) }}><List size={16} aria-hidden="true" />{t('All entries')}</button>
          {owner && <button type="button" className="chronicle-icon" aria-label={t('Add chronicle entry')} title={t('Add chronicle entry')} onClick={onAdd}><Plus size={18} aria-hidden="true" /></button>}
        </div>
        <button type="button" className="chronicle-icon" aria-label={t('Close')} title={t('Close')} onClick={onClose}><X size={18} aria-hidden="true" /></button>
      </header>
      <div ref={scroller} className="chronicle-scroll">
        {status === 'loading' ? (
          <div className="chronicle-loading" aria-hidden><i style={{ width: '80%' }} /><i style={{ width: '100%' }} /><i style={{ width: '60%' }} /></div>
        ) : status === 'error' ? (
          <button type="button" className="chronicle-near" onClick={onRetry}>{t('Try again')}</button>
        ) : !entries.length ? (
          <p className="chronicle-empty">{t('No entries yet. Use + to add one.')}</p>
        ) : listing ? (
          <ul className="chronicle-list" aria-label={t('All entries')}>
            {[...entries].sort((a, b) => a.fromYear - b.fromYear || a.key.localeCompare(b.key)).map((e) => (
              <li key={e.key}>
                <button type="button" className={active.includes(e) ? 'current' : undefined} aria-current={active.includes(e) || undefined} onClick={() => jump(e)}>
                  <span className="chronicle-kicker">{formatSpan(e.from, e.to, lang)}</span>
                  <span className="chronicle-list-title">{title(e)}</span>
                </button>
              </li>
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
