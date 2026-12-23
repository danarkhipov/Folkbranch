'use client'
import { pendingCardTab, useCardTabRequests } from '@/lib/card-tab'
import { useCallback, useContext, useDeferredValue, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { lazyPart } from './lazy'
import { FRAMES } from './window-frames'
import { Search } from 'lucide-react'
import { Tabs, TabsContent, TabsTrigger } from '@/components/ui/tabs'
import { CardTabStrip } from './card-tab-strip'
import { cardTabs, homeTab } from './card-tabs'
import { api, avatarUrl, Presence, useApp, useDates, usePersonSave } from '@/lib/client'
import { yourTerm } from '@/lib/kinship'
import { editValue,  } from '@/lib/claims'
import { patronymicFrom } from '@/lib/names'
import { useTellCard } from '@/lib/follow-card'
import { normal } from '@/lib/search/words'
import { cn } from '@/lib/utils'
import { Settled } from '@/components/ui/settled'
import { personName, type ClaimField, type HistoryEntry, type PageMeta, type Person, type Story } from '@/lib/types'
import { PanelEdge, useCardSize } from './panel-size'
import { toTabs } from './card-scroll'
import { frameUp, FromWindowFrame } from '@/components/ui/window-swap'
import { MatchLine, useEsc, type SearchHit } from './person-pickers'
import { Field, SearchTerms } from './person-fields'
import { AvatarButton } from './person-avatar'
import { CardName } from './card-name'
import { FamilyTab } from './person-family'
import { PhotosTab } from './person-photos'
import { Details } from './person-details'
import { StoriesTab } from './person-stories'
import { PersonHistory } from './side-panels'
import { CardMarkerStrip, GenogramTab } from './genogram'
import { CloseButton, DialogControl } from '@/components/ui/icon-button'
import { Button } from '@/components/ui/button'
import { ActionIcon } from '@/components/ui/action-button'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'
import { qk } from '@/lib/query-keys'
import { importRetry } from '@/lib/import-retry'
import { usePhone } from '@/components/hooks/use-phone'

const NO_TERMS: string[] = []
const RECENT = 7 * 24 * 3600 * 1000
/** Found in the card's own heading: no need to leave the tab the card opens on. */
const HEADER_KEYS = new Set(['givenName', 'surname', 'patronymic', 'maidenName'])

/**
 * Colours the found words in whatever the tab shows, a biography included, and brings the first one into view.
 * Text boxes do theirs themselves: see GrowText.
 */
function useSearchMarks(box: RefObject<HTMLElement | null>, terms: string[], tab: string | null) {
  useEffect(() => {
    const registry = (globalThis as unknown as { CSS?: { highlights?: Map<string, unknown> } }).CSS?.highlights
    const Paint = (globalThis as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight
    const root = box.current
    if (!root || !terms.length) { registry?.delete('search'); return }
    const wanted = [...new Set(terms.map(normal))].filter(Boolean)
    let scrolled = false
    const paint = () => {
      const ranges: Range[] = []
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const parent = n.parentElement
        if (!n.nodeValue || !parent || parent.closest('textarea, input, .grow-marks, mark, [hidden], [data-state=inactive]')) continue
        const low = normal(n.nodeValue)
        for (const w of wanted) for (let i = low.indexOf(w); i >= 0; i = low.indexOf(w, i + w.length)) {
          const r = new Range()
          r.setStart(n, i)
          r.setEnd(n, i + w.length)
          ranges.push(r)
        }
      }
      if (registry && Paint) registry.set('search', new Paint(...ranges))
      if (scrolled) return
      const panel = root.querySelector('[role=tabpanel][data-state=active]')
      const first = panel?.querySelector('.grow-marks mark') ?? ranges.find((r) => panel?.contains(r.startContainer))?.startContainer.parentElement
      if (first) {
        scrolled = true
        first.closest('details')?.setAttribute('open', '')
        first.scrollIntoView({ block: 'center' })
      }
    }
    paint()
    // The tab and the biography's editor fill in a moment later.
    let timer: ReturnType<typeof setTimeout>
    const watcher = new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(paint, 100) })
    watcher.observe(root, { childList: true, subtree: true, characterData: true })
    return () => { watcher.disconnect(); clearTimeout(timer); registry?.delete('search') }
  }, [box, terms, tab])
}

const SuggestDialog = lazyPart(() => import('./suggest-dialog').then((m) => m.SuggestDialog), { rank: 20, frame: FRAMES.suggest })
// The Biography tab's tree and pages load when the tab is first opened, not with the card.
const Pages = lazyPart(() => import('./person-pages').then((m) => m.Pages), { frame: 'fill', rank: 2, name: 'pages' })

/** The card's printable sheet; also fetched ahead for use without a connection (lazy.tsx), from here so the files match. */
const loadSheet = () => importRetry(() => Promise.all([import('@/lib/person-sheet'), import('./waiting-page')]))

/**
 * On a phone the whole card scrolls (globals.css, "The card on a phone"): its head goes up with the text and the tabs stay at the top.
 * Says whether the head is out of sight, and keeps the tabs where they are when another tab or person comes in.
 */
function useHeadAway(box: RefObject<HTMLElement | null>, on: boolean, personId: string, tab: string) {
  const [away, setAway] = useState(false)
  useEffect(() => {
    const card = box.current, head = card?.querySelector('.person-card-header')
    if (!on || !card || !head) return
    const seen = new IntersectionObserver(([e]) => setAway(!e.isIntersecting), { root: card })
    seen.observe(head)
    return () => { seen.disconnect(); setAway(false) }
  }, [box, on])
  useEffect(() => { if (on) box.current?.scrollTo({ top: 0, behavior: 'instant' }) }, [box, on, personId])
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    if (on) toTabs(box.current)
  }, [box, on, tab])
  return away
}

/** When a panel last went away: the next one that opens straight after it does not slide in again. */
let closedAt = 0

export function PersonPanel({ person, hit, onClearHit, onClose, onDelete }: { person: Person; hit: SearchHit | null; onClearHit: () => void; onClose: () => void; onDelete: (id: string) => void }) {
  const { width: [width, setWidth], height: [height, setHeight] } = useCardSize()
  const [swapped] = useState(frameUp)
  const app = useApp()
  const fmt = useDates()
  const { t, canEdit, me, family, lang, archiveLang, graph, byId, notify } = app
  const present = useContext(Presence)
  const hereToo = present.filter((o) => o.focusId === person.id).map((o) => o.name)
  const [full, setFull] = useState(false)
  useEsc(onClose)
  const qc = useQueryClient()
  const patch = usePersonSave(person, (e) => {
    const { status } = e as Error & { status?: number }
    if (status === 409 || status === 404) {
      notify(t(status === 409 ? 'This was just changed on another device or by someone else. The new version is shown; please check it.' : 'This person has just been deleted.'))
      qc.invalidateQueries({ queryKey: qk.graph })
      return
    }
    notify(t('Not saved. What you wrote is still on this screen. Check the connection and try again.'), [{ label: t('Try again'), run: () => patch.mutate(patch.variables as Partial<Person>) }], true)
  })
  /** A name with versions keeps them in step: typing corrects the main one. */
  const saveName = (key: ClaimField) => (v: string) => patch.mutate(person.claims.some((c) => c.field === key) ? editValue(person, key, v) : { [key]: v })
  // What the card asks the server for is asked once its first frame is out (settledTab, below, is empty until then).
  const [ready, setReady] = useState(false)
  useEffect(() => { const frame = requestAnimationFrame(() => setReady(true)); return () => cancelAnimationFrame(frame) }, [])
  const { data: changes } = useQuery({ queryKey: qk.historyOf(person.id), queryFn: () => api<HistoryEntry[]>(`persons/${person.id}/history`), enabled: !me.guest && ready })
  // Someone else's recent edit is worth a word before anyone relies on the card.
  const last = changes?.find((r) => !r.undoOf && !r.undoneAt)
  const changedByOther = last && last.userId !== me.id && Date.now() - last.at < RECENT ? last : null
  const [tab, selectTab] = useState<string | null>(hit?.matches.find((m) => !HEADER_KEYS.has(m.key))?.tab ?? (hit ? 'details' : pendingCardTab(person.id)))
  // The first tab mounts after the stand-in has gone, sometimes after the pages query.
  const [fromFrame, setFromFrame] = useState(swapped)
  const setTab = useCallback((next: string) => {
    setFromFrame(false)
    selectTab(next)
  }, [])
  // Chosen once, as the card opens: what is read or written later never moves the reader to another tab.
  const [home] = useState(() => homeTab(person, graph, canEdit, qc.getQueryData<PageMeta[]>(qk.pagesOf(person.id))))
  const activeTab = tab ?? home
  // The card's frame (name, buttons, tabs) is drawn first, and a tab's content in the render right after it: on opening and on every change of tab.
  const settledTab = useDeferredValue(activeTab, '')
  // A marker on the chart opens the card on its Genogram tab, at that marker.
  const [pageId, setPageId] = useState<string | undefined>(hit?.matches.find((m) => m.tab === 'pages')?.refId)
  useCardTabRequests(person.id, setTab, setPageId)
  const box = useRef<HTMLElement>(null)
  useTellCard(box, [full, width])
  const phone = usePhone()
  const headAway = useHeadAway(box, phone, person.id, activeTab)
  // From the keyboard, the card that just opened is where to go on from. A mouse stays where it is.
  useEffect(() => { if (document.activeElement?.matches('.card-main:focus-visible')) box.current?.focus({ preventScroll: true }) }, [])
  // What a search found, or else what someone else just changed: the same mark, the same way to find it.
  const changedValues = changedByOther?.details?.flatMap((d) => (d.after ? [d.after] : [])) ?? NO_TERMS
  const terms = useMemo(() => hit?.terms ?? (changedValues.length ? changedValues : NO_TERMS), [hit, changedValues.join('\n')]) // eslint-disable-line react-hooks/exhaustive-deps
  useSearchMarks(box, terms, tab)
  /** Opens a tab and, when given, puts the cursor in that field. */
  const go = (next: string, fieldId?: string) => {
    setTab(next)
    if (fieldId) setTimeout(() => document.getElementById(fieldId)?.focus(), 60)
  }
  const father = graph.parentChild.filter((l) => l.childId === person.id && l.kind === 'birth').map((l) => byId.get(l.parentId)).find((p) => p?.sex === 'M')
  const suggested = canEdit && archiveLang === 'ru' && !person.patronymic && father ? patronymicFrom(father.givenName, person.sex) : ''
  const toMe = me.personId && me.personId !== person.id ? family.relation(me.personId, person.id, lang) : null
  const ro = !canEdit
  const [addPatronymic, setAddPatronymic] = useState(false)
  const [addMaiden, setAddMaiden] = useState(false)
  const [suggesting, setSuggesting] = useState(false)
  const [menu, setMenu] = useState(false)
  /** The card on paper: only what this person may see, in a separate printable view. */
  const printSheet = async () => {
    // Open while the menu action still has a user gesture: iPad Safari may block a window opened after fetching pages.
    const printWindow = window.open('', '_blank')
    if (!printWindow) { notify(t('The sheet could not be made. Try again.')); return }
    try {
      const [{ personSheet }, { waitingPage }] = await loadSheet()
      const showStep = waitingPage(printWindow, { lang, title: personName(person) || t('Untitled'), first: t('Preparing the sheet…'), cancel: t('Cancel') })
      const list = await api<PageMeta[]>(`persons/${person.id}/pages`).catch(() => [] as PageMeta[])
      let loaded = 0
      const counted = () => showStep(`${t('Loading pages')}: ${t('{done} of {total}').replace('{done}', String(loaded)).replace('{total}', String(list.length))}`)
      if (list.length) counted()
      const pages = await Promise.all(list.map(async (m) => { const p = await api<{ title: string; content: string }>(`pages/${m.id}`); loaded++; counted(); return { title: p.title, content: JSON.parse(p.content || '[]') } }))
      // Closing the window is how this is cancelled.
      if (printWindow.closed) return
      showStep(t('Preparing the sheet…'))
      const stories = await api<Story[]>(`persons/${person.id}/stories`).catch(() => [] as Story[])
      const html = personSheet({ person, graph, pages, stories, avatar: avatarUrl(person), t, lang })
      const doc = printWindow.document
      doc.open()
      doc.write(html)
      doc.close()
      const button = doc.createElement('button')
      button.textContent = t('Print or save as PDF')
      button.type = 'button'
      button.onclick = () => printWindow.print()
      button.className = 'print-action'
      const style = doc.createElement('style')
      style.textContent = '.print-action{margin:12px 0;padding:10px 16px;font:inherit;cursor:pointer}@media print{.print-action{display:none}}'
      doc.head.append(style)
      doc.body.prepend(button)
      await Promise.all([...doc.images].map((img) => img.complete ? null : new Promise<void>((resolve) => {
        const done = () => resolve()
        img.addEventListener('load', done, { once: true })
        img.addEventListener('error', done, { once: true })
        setTimeout(done, 5000)
      })))
      printWindow.focus()
      printWindow.print()
    } catch (e) {
      if (printWindow.closed) return
      printWindow.close()
      notify(`${t('The sheet could not be made. Try again.')} ${(e as Error).message}`, [{ label: t('Try again'), run: () => void printSheet() }])
    }
  }
  // Sliding in is for opening the panel; going from one person to the next only changes what is inside.
  const [entering] = useState(() => Date.now() - closedAt > 300)
  useEffect(() => () => { closedAt = Date.now() }, [])
  return (
    <SearchTerms.Provider value={terms}>
    <aside ref={box} tabIndex={-1} aria-label={personName(person) || t('Untitled')} className={cn('panel', full && 'full', (!entering || swapped) && 'panel-still')} style={{ '--panel-w': `${width}px`, '--panel-h': `${height}px` } as React.CSSProperties}>
      <PanelEdge edge="left" label={'Card width'} width={width} home={480} onWidth={setWidth} className="max-sm:hidden" />
      <PanelEdge edge="top" label={'Card height'} width={height} home={Math.round((typeof window === 'undefined' ? 800 : window.innerHeight) * 0.7)} onWidth={setHeight} className="sm:hidden" />
      {/* One height for every person (globals.css, .person-card-header): the tabs under it never move from card to card. */}
      <header className="person-card-header">
        <div className="pch-ava"><AvatarButton person={person} /></div>
        <CardName full={[person.givenName, person.patronymic, person.surname].filter(Boolean).join(' ')} short={person.patronymic && person.surname && person.givenName ? `${person.givenName} ${person.surname}` : undefined} readOnly={ro}>
          <Field fit readOnly={ro} value={person.givenName} placeholder={t('Given name')} onSave={saveName('givenName')} />
          {(person.patronymic || addPatronymic) && <Field id="f-patronymic" fit readOnly={ro} value={person.patronymic} placeholder={t('Patronymic')} onSave={saveName('patronymic')} />}
          <Field fit readOnly={ro} value={person.surname} placeholder={t('Surname')} onSave={saveName('surname')} />
        </CardName>
        {/* Everything else about who this is, on one line that scrolls when there is a lot of it. */}
        <div className="pch-meta">
          {(person.maidenName || addMaiden) && <span className="pch-maiden"><span className="text-ink-faint">{t('maiden name')}:</span><Field id="f-maiden" fit readOnly={ro} value={person.maidenName} placeholder={t('maiden name')} onSave={saveName('maidenName')} /></span>}
          {toMe && <span className="text-rust">{yourTerm(toMe.label, person.sex, lang)}</span>}
          {me.personId === person.id && <span className="text-rust">{t('This is you')}</span>}
          <CardMarkerStrip person={person} onOpen={() => setTab('genogram')} />
          {hereToo.length > 0 && <span>{t('Also here')}: {hereToo.join(', ')}</span>}
          {!person.maidenName && !addMaiden && !ro && person.sex === 'F' && <Button variant="link" className="px-0" onClick={() => { setAddMaiden(true); setTimeout(() => document.getElementById('f-maiden')?.focus(), 30) }}>+ {t('maiden name')}</Button>}
          {!person.patronymic && !addPatronymic && !ro && archiveLang === 'ru' && !suggested && <Button variant="link" className="px-0" onClick={() => { setAddPatronymic(true); setTimeout(() => document.getElementById('f-patronymic')?.focus(), 30) }}>{t('Add patronymic')}</Button>}
          {!person.patronymic && !ro && archiveLang === 'ru' && suggested && <Button variant="link" className="px-0" title={t('Fill in from the father\'s name')} onClick={() => patch.mutate({ patronymic: suggested })}>{t('Add patronymic')} «{suggested}»</Button>}
          {ro && !me.guest && <Button variant="link" className="flex items-center gap-1" onClick={() => setSuggesting(true)}><ActionIcon action="edit" size={12} /> {t('Suggest a correction')}</Button>}
        </div>
        {/* Closing stands apart from expanding, with the menu between them: a finger does not take one for the other. */}
        <div className="pch-ctl">
          <DialogControl kind={full ? 'collapse' : 'expand'} aria-expanded={full} label={t(full ? 'Collapse' : 'Expand')} onClick={() => setFull(!full)} />
          <Menu open={menu} onOpenChange={setMenu}>
            <MenuTrigger asChild><DialogControl action="more" label={t('More')} /></MenuTrigger>
            <MenuContent align="end" className="w-56">
              <MenuItem action="print" onSelect={() => void printSheet()}>{t('Print or save as PDF')}</MenuItem>
              {!me.guest && <MenuItem action="history" onSelect={() => setTab('history')}>{t('Change history')}</MenuItem>}
              {canEdit && <MenuItem action="delete" onSelect={() => onDelete(person.id)}>{t('Delete person')}</MenuItem>}
            </MenuContent>
          </Menu>
          <CloseButton onClick={onClose} />
        </div>
      </header>

      <Tabs value={activeTab} onValueChange={setTab} className="flex-1 min-h-0 flex flex-col gap-0">
        <CardTabStrip active={activeTab} end={headAway && <CloseButton className="ms-auto" onClick={onClose} />}>
          {cardTabs(person, graph, me, canEdit).map(([id, key]) => <TabsTrigger key={id} value={id} data-warm={id === 'photos' ? 'photo' : id === 'pages' ? 'pages' : undefined}>{t(key)}</TabsTrigger>)}
        </CardTabStrip>
        {/* Under the tab line: what appears on one card only must not move the tabs. */}
        {changedByOther && !hit && (
          <Button variant="ghost" className="mx-3 mb-2 h-auto min-h-0 flex-none justify-start gap-1.5 whitespace-normal bg-muted px-2.5 py-1.5 text-left text-xs font-normal text-ink-soft hover:text-ink" onClick={() => setTab('history')}>
            <ActionIcon action="history" size={13} className="flex-none" />
            <span className="min-w-0 break-anywhere">{t('Last change')}: {changedByOther.actorName}, {fmt.stamp(changedByOther.at)}{changedByOther.details?.length ? ` · ${changedByOther.details.map((d) => d.label).join(', ')}` : ''}</span>
          </Button>
        )}
        {hit && (
          <div className="mx-3 mb-2 flex flex-none items-start gap-2 rounded-lg bg-muted px-2.5 py-1.5 text-xs max-h-28 overflow-y-auto">
            <Search size={13} className="mt-0.5 flex-none text-ink-soft" />
            <div className="min-w-0 flex-1">
              <div className="text-ink-soft">{t('Found for')} «{hit.query}»</div>
              {hit.matches.slice(0, 5).map((m, i) => <Button key={i} variant="link" size="xs" className="block h-auto w-full min-h-0 text-left text-inherit no-underline hover:underline" onClick={() => { setTab(m.tab); if (m.tab === 'pages') setPageId(m.refId) }}><MatchLine match={m} /></Button>)}
            </div>
            <CloseButton size="inline" action="clear" className="text-ink-faint hover:text-ink" label={t('Remove the marks')} onClick={onClearHit} />
          </div>
        )}
        <TabsContent value="pages" className="flex-1 min-h-0 overflow-hidden">{settledTab === 'pages' && <FromWindowFrame value={fromFrame}><Pages key={pageId} person={person} full={full} startAt={pageId} onDetails={() => go('details')} /></FromWindowFrame>}</TabsContent>
        <TabsContent value="details" className="flex-1 min-h-0 overflow-auto pt-3">
          {settledTab === 'details' && <Settled fromFrame={fromFrame}><Details person={person} patch={patch.mutateAsync} /></Settled>}
        </TabsContent>
        <TabsContent value="family" className="flex-1 min-h-0 overflow-auto pt-3">{settledTab === 'family' && <Settled fromFrame={fromFrame}><FamilyTab person={person} /></Settled>}</TabsContent>
        <TabsContent value="photos" className="flex-1 min-h-0 overflow-auto">{settledTab === 'photos' && <Settled fromFrame={fromFrame}><PhotosTab person={person} /></Settled>}</TabsContent>
        <TabsContent value="stories" className="flex-1 min-h-0 overflow-auto">{settledTab === 'stories' && <Settled fromFrame={fromFrame}><StoriesTab person={person} /></Settled>}</TabsContent>
        <TabsContent value="genogram" className="flex-1 min-h-0 overflow-auto pt-3">{settledTab === 'genogram' && <Settled fromFrame={fromFrame}><GenogramTab person={person} save={patch.mutateAsync} /></Settled>}</TabsContent>
        {!me.guest && <TabsContent value="history" className="flex-1 min-h-0 overflow-auto pt-3">{settledTab === 'history' && <Settled fromFrame={fromFrame}><PersonHistory personId={person.id} /></Settled>}</TabsContent>}
      </Tabs>
      {suggesting && <SuggestDialog person={person} onClose={() => setSuggesting(false)} />}
    </aside>
    </SearchTerms.Provider>
  )
}

PersonPanel.prepare = loadSheet
