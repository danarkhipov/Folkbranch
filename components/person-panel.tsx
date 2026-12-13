'use client'
import { pendingCardTab, useCardTabRequests } from '@/lib/card-tab'
import { appWidth } from '@/lib/app-box'
import { useContext, useDeferredValue, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import dynamic from 'next/dynamic'
import { Search } from 'lucide-react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { api, avatarUrl, Presence, useApp, useDates, usePersonSave } from '@/lib/client'
import { yourTerm } from '@/lib/kinship'
import { editValue,  } from '@/lib/claims'
import { patronymicFrom } from '@/lib/names'
import { normal } from '@/lib/search/words'
import { cn } from '@/lib/utils'
import { personName, type ClaimField, type HistoryEntry, type PageMeta, type Person, type Story } from '@/lib/types'
import { PanelEdge, useStoredSize } from './panel-size'
import { MatchLine, useEsc, type SearchHit } from './person-pickers'
import { Field, SearchTerms } from './person-fields'
import { AvatarButton } from './person-avatar'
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

const SuggestDialog = dynamic(() => import('./suggest-dialog').then((m) => m.SuggestDialog), { ssr: false })
// The Biography tab's tree and pages load when the tab is first opened, not with the card.
const Pages = dynamic(() => import('./person-pages').then((m) => m.Pages), { ssr: false })

/** When a panel last went away: the next one that opens straight after it does not slide in again. */
let closedAt = 0

export function PersonPanel({ person, hit, onClearHit, onClose, onDelete }: { person: Person; hit: SearchHit | null; onClearHit: () => void; onClose: () => void; onDelete: (id: string) => void }) {
  const [width, setWidth] = useStoredSize('person-panel-width', 480, (w) => Math.round(Math.max(360, Math.min(w, appWidth() - 80))))
  const [height, setHeight] = useStoredSize('person-panel-height', 560, (h) => Math.round(Math.max(240, Math.min(h, window.innerHeight - 16))))
  const app = useApp()
  const fmt = useDates()
  const { t, canEdit, me, family, lang, archiveLang, graph, byId, notify } = app
  const present = useContext(Presence)
  const hereToo = present.filter((o) => o.focusId === person.id).map((o) => o.name)
  const [full, setFull] = useState(false)
  const tabsViewport = useRef<HTMLDivElement>(null)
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
  const { data: pageList, isPending: pagesPending } = useQuery({ queryKey: qk.pagesOf(person.id), queryFn: () => api<PageMeta[]>(`persons/${person.id}/pages`), enabled: ready })
  const { data: changes } = useQuery({ queryKey: qk.historyOf(person.id), queryFn: () => api<HistoryEntry[]>(`persons/${person.id}/history`), enabled: !me.guest && ready })
  // Someone else's recent edit is worth a word before anyone relies on the card.
  const last = changes?.find((r) => !r.undoOf && !r.undoneAt)
  const changedByOther = last && last.userId !== me.id && Date.now() - last.at < RECENT ? last : null
  const [tab, setTab] = useState<string | null>(hit?.matches.find((m) => !HEADER_KEYS.has(m.key))?.tab ?? (hit ? 'details' : pendingCardTab(person.id)))
  const activeTab = tab ?? (pageList && !pageList.length ? (!canEdit ? 'family' : person.birthDate || person.deathDate ? 'details' : 'pages') : 'pages')
  // Keep the selected tab visible when a narrow card's tab row is scrolled.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const viewport = tabsViewport.current
      const selected = viewport?.querySelector<HTMLElement>('[role="tab"][data-state="active"]')
      if (!viewport || !selected) return
      const left = selected.offsetLeft
      const right = left + selected.offsetWidth
      if (left < viewport.scrollLeft) viewport.scrollTo({ left, behavior: 'auto' })
      else if (right > viewport.scrollLeft + viewport.clientWidth) viewport.scrollTo({ left: right - viewport.clientWidth, behavior: 'auto' })
    })
    return () => cancelAnimationFrame(frame)
  }, [activeTab])
  // The card's frame (name, buttons, tabs) is drawn first, and a tab's content in the render right after it: on opening and on every change of tab.
  const settledTab = useDeferredValue(activeTab, '')
  // A marker on the chart opens the card on its Genogram tab, at that marker.
  useCardTabRequests(person.id, setTab)
  const [pageId, setPageId] = useState<string | undefined>(hit?.matches.find((m) => m.tab === 'pages')?.refId)
  const box = useRef<HTMLElement>(null)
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
  const [suggesting, setSuggesting] = useState(false)
  const [menu, setMenu] = useState(false)
  /** The card on paper: built from what this person may see, printed from a frame so the app stays as it is. */
  const printSheet = async () => {
    try {
      const { personSheet } = await import('@/lib/person-sheet')
      const list = await api<PageMeta[]>(`persons/${person.id}/pages`).catch(() => [] as PageMeta[])
      const pages = await Promise.all(list.map(async (m) => { const p = await api<{ title: string; content: string }>(`pages/${m.id}`); return { title: p.title, content: JSON.parse(p.content || '[]') } }))
      const stories = await api<Story[]>(`persons/${person.id}/stories`).catch(() => [] as Story[])
      const html = personSheet({ person, graph, pages, stories, avatar: avatarUrl(person), t, lang })
      const frame = document.createElement('iframe')
      frame.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0'
      frame.srcdoc = html
      frame.onload = async () => {
        const doc = frame.contentDocument!
        await Promise.all([...doc.images].map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r }))))
        frame.contentWindow!.print()
        setTimeout(() => frame.remove(), 60_000)
      }
      document.body.append(frame)
    } catch {
      notify(t('The sheet could not be made. Try again.'))
    }
  }
  // Beside the buttons a long name would break inside its words, so it takes a line of its own.
  const longName = personName(person).length > 28
  // On a phone the controls are 40 px wide, and a name of more than a few letters would break inside its words beside them.
  const midName = personName(person).length > 14

  // Sliding in is for opening the panel; going from one person to the next only changes what is inside.
  const [entering] = useState(() => Date.now() - closedAt > 300)
  useEffect(() => () => { closedAt = Date.now() }, [])
  return (
    <SearchTerms.Provider value={terms}>
    <aside ref={box} tabIndex={-1} aria-label={personName(person) || t('Untitled')} className={cn('panel', full && 'full', !entering && 'panel-still')} style={{ '--panel-w': `${width}px`, '--panel-h': `${height}px` } as React.CSSProperties}>
      <PanelEdge edge="left" label={'Card width'} width={width} home={480} onWidth={setWidth} className="max-sm:hidden" />
      <PanelEdge edge="top" label={'Card height'} width={height} home={Math.round((typeof window === 'undefined' ? 800 : window.innerHeight) * 0.7)} onWidth={setHeight} className="sm:hidden" />
      <header className={cn('flex flex-none items-start gap-3 pl-4 pr-2 pt-3 pb-2 max-h-[38%] overflow-y-auto max-[360px]:flex-wrap', longName && 'flex-wrap', midName && 'max-sm:flex-wrap')}>
        <div className="flex-none"><AvatarButton person={person} /></div>
        <div className={cn('min-w-0 flex-1 max-[360px]:order-last max-[360px]:basis-full', longName && 'order-last basis-full', midName && 'max-sm:order-last max-sm:basis-full')}>
          <div className="flex flex-wrap items-baseline gap-x-1.5 font-serif text-lg font-medium leading-snug min-w-0 max-sm:text-[17px]">
            <Field fit readOnly={ro} value={person.givenName} placeholder={t('Given name')} onSave={saveName('givenName')} />
            {(person.patronymic || addPatronymic) && <Field id="f-patronymic" fit readOnly={ro} value={person.patronymic} placeholder={t('Patronymic')} onSave={saveName('patronymic')} />}
            <Field fit readOnly={ro} value={person.surname} placeholder={t('Surname')} onSave={saveName('surname')} />
          </div>
          <div className="flex flex-wrap items-center gap-x-2 text-xs text-ink-soft [&>button]:whitespace-nowrap">
            {(person.maidenName || (!ro && person.sex === 'F')) && <Field fit readOnly={ro} value={person.maidenName} placeholder={t('maiden name')} onSave={saveName('maidenName')} />}
            {!person.patronymic && !addPatronymic && !ro && archiveLang === 'ru' && !suggested && <Button variant="link" className="px-0" onClick={() => { setAddPatronymic(true); setTimeout(() => document.getElementById('f-patronymic')?.focus(), 30) }}>{t('Add patronymic')}</Button>}
            {!person.patronymic && !ro && archiveLang === 'ru' && suggested && <Button variant="link" title={t('Fill in from the father\'s name')} onClick={() => patch.mutate({ patronymic: suggested })}>{t('Add patronymic')} «{suggested}»</Button>}
            {toMe && <span className="text-rust">{yourTerm(toMe.label, person.sex, lang)}</span>}
            {me.personId === person.id && <span className="text-rust">{t('This is you')}</span>}
            {hereToo.length > 0 && <span className="whitespace-nowrap">{t('Also here')}: {hereToo.join(', ')}</span>}
            {ro && !me.guest && <Button variant="link" className="flex items-center gap-1" onClick={() => setSuggesting(true)}><ActionIcon action="edit" size={12} /> {t('Suggest a correction')}</Button>}
          </div>
        </div>
        <div className="sticky top-0 z-10 flex flex-none gap-0.5 -mt-1 ml-auto rounded-lg bg-[#fffdf8]">
          {(
            <Menu open={menu} onOpenChange={setMenu}>
              <MenuTrigger asChild><DialogControl action="more" label={t('More')} /></MenuTrigger>
              <MenuContent align="end" className="w-56">
                <MenuItem action="print" onSelect={() => void printSheet()}>{t('Print or save as PDF')}</MenuItem>
                {!me.guest && <MenuItem action="history" onSelect={() => setTab('history')}>{t('Change history')}</MenuItem>}
                {canEdit && <MenuItem action="delete" onSelect={() => onDelete(person.id)}>{t('Delete person')}</MenuItem>}
              </MenuContent>
            </Menu>
          )}
          <DialogControl kind={full ? 'collapse' : 'expand'} aria-expanded={full} label={t(full ? 'Collapse' : 'Expand')} onClick={() => setFull(!full)} />
          <CloseButton onClick={onClose} />
        </div>
      </header>
      {/* Under the name, the whole width of the card: a phone's narrow name column would break the words. */}
      <div className="flex-none px-4 pb-2 empty:hidden"><CardMarkerStrip person={person} onOpen={() => setTab('genogram')} /></div>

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
      <Tabs value={activeTab} onValueChange={setTab} className="flex-1 min-h-0 flex flex-col gap-0">
        <TabsList ref={tabsViewport} className="panel-tabs mx-3 w-fit max-w-[calc(100%-1.5rem)] justify-start bg-muted">
          <TabsTrigger value="details" className="text-sm">{t('Details_info')}</TabsTrigger>
          <TabsTrigger value="pages" className="text-sm">{t('Biography')}</TabsTrigger>
          <TabsTrigger value="family" className="text-sm">{t('Family')}</TabsTrigger>
          <TabsTrigger value="photos" className="text-sm">{t('Photos_short')}</TabsTrigger>
          <TabsTrigger value="stories" className="text-sm">{t('Stories')}</TabsTrigger>
          {(canEdit || !!person.markers?.length || !!graph.ties?.some((x) => x.aId === person.id || x.bId === person.id)) && <TabsTrigger value="genogram" className="text-sm">{t('Genogram')}</TabsTrigger>}
        </TabsList>
        {/* Which tab a card opens on depends on whether it has pages: until that is known the editor is not built, only to be thrown away. */}
        <TabsContent value="pages" className="flex-1 min-h-0 overflow-hidden">{settledTab === 'pages' && !(tab === null && pagesPending) && <Pages key={pageId} person={person} full={full} startAt={pageId} onDetails={() => go('details')} />}</TabsContent>
        <TabsContent value="details" className="flex-1 min-h-0 overflow-auto pt-3">
          {settledTab === 'details' && <Details person={person} patch={patch.mutateAsync} />}
        </TabsContent>
        <TabsContent value="family" className="flex-1 min-h-0 overflow-auto pt-3">{settledTab === 'family' && <FamilyTab person={person} />}</TabsContent>
        <TabsContent value="photos" className="flex-1 min-h-0 overflow-auto">{settledTab === 'photos' && <PhotosTab person={person} />}</TabsContent>
        <TabsContent value="stories" className="flex-1 min-h-0 overflow-auto">{settledTab === 'stories' && <StoriesTab person={person} />}</TabsContent>
        <TabsContent value="genogram" className="flex-1 min-h-0 overflow-auto pt-3">{settledTab === 'genogram' && <GenogramTab person={person} save={patch.mutateAsync} />}</TabsContent>
        {!me.guest && <TabsContent value="history" className="flex-1 min-h-0 overflow-auto pt-3">{settledTab === 'history' && <PersonHistory personId={person.id} />}</TabsContent>}
      </Tabs>
      {suggesting && <SuggestDialog person={person} onClose={() => setSuggesting(false)} />}
    </aside>
    </SearchTerms.Provider>
  )
}

