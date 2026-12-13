'use client'
import { translate } from '@/lib/i18n'
import { pageLang } from '@/lib/languages'
import { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BlockNoteSchema, defaultInlineContentSpecs } from '@blocknote/core'
import { filterSuggestionItems, SideMenuExtension } from '@blocknote/core/extensions'
import { ru, en, es } from '@blocknote/core/locales'
import { AddBlockButton, BlockColorsItem, BlockNoteDefaultUI, ComponentsContext, createReactInlineContentSpec, DragHandleButton, DragHandleMenu, FormattingToolbar, FormattingToolbarController, getDefaultReactSlashMenuItems, getFormattingToolbarItems, RemoveBlockItem, SideMenu, SideMenuController, SuggestionMenuController, TableColumnHeaderItem, TableRowHeaderItem, useBlockNoteEditor, useComponentsContext, useCreateBlockNote, useDictionary, useExtensionState, type SideMenuProps } from '@blocknote/react'
import { FilePlus2, FileSymlink, Link2, TriangleAlert, Unlink } from 'lucide-react'
import { BlockNoteView } from '@blocknote/mantine'
import '@blocknote/core/fonts/inter.css'
import '@blocknote/mantine/style.css'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { api, useApp } from '@/lib/client'
import { clearDraft, hashText, loadDraft, onRebase, purgeStaleDrafts, type Draft } from '@/lib/autosave'
import { createSaveQueue, takeQueue, track, type SaveState } from '@/lib/save-queue'
import { pageText, pageWeight } from '@/lib/page-text'
import { CompareDialog, ConflictPanel, DraftOffer, SaveStatus, type CopyKind } from './save-status'
import { headingsOf, type Heading } from '@/lib/page-tree'
import { pageLinksOf } from '@/lib/page-links'
import { matchPages } from '@/lib/page-mentions'
import { activeApiTransport } from '@/lib/api-transport'
import { resolveDemoFileUrl } from '@/lib/browser-demo/media-url'
import { decorateBlocks } from '@/lib/linkify'
import { pageReferences } from '@/lib/page-decorations'
import { compareNames, personName, shownTags, type Media, type Page, type PageMeta } from '@/lib/types'
import { GrowText, ReadText } from './person-fields'
import { LinkToPageDialog, PageLinkBlock, PageLinkContext } from './page-link-block'
import { blockSpecs as fileBlockSpecs } from './editor-blocks'
import { alignToFirstLine } from './editor-first-line'
import { lucideComponents, withLucide } from './editor-icons'
import { PageIconButton } from './page-icon-button'
import { PageMenu, type PageActions } from './page-menu'
import { SubPages } from './page-subpages'
import { MentionMenu, MentionMore, MentionQuery, type MentionItem } from './mention-menu'
import { findByName } from '@/lib/name-match'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { DOC_FRAGMENT, DOC_TITLE, INLINE_CONFIGS } from '@/lib/page-schema'
import { withCollaboration } from '@blocknote/core/yjs'
import { openDoc, type DocHandle } from '@/lib/sync/doc-provider'
import { Collaborators } from './collaborators'
import { actionHint, actionLabel, useMacKeys } from '@/components/ui/actions'
import { ActionIcon } from '@/components/ui/action-button'
import { qk } from '@/lib/query-keys'
import { newId } from '@/lib/util/id'

const Mention = createReactInlineContentSpec(
  INLINE_CONFIGS.mention,
  {
    render: (props) => (
      <span className="mention-chip" data-mention={props.inlineContent.props.personId}><span className="mention-at">@</span>{props.inlineContent.props.label}</span>
    ),
  },
)

/** A mark on a paragraph: nobody has checked this yet. */
const Unverified = createReactInlineContentSpec(
  INLINE_CONFIGS.unverified,
  { render: () => <span className="mark-chip unverified"><TriangleAlert size={12} className="me-1 inline -mt-0.5" aria-hidden /> {translate(typeof document !== 'undefined' ? pageLang() : 'ru', 'not verified')}</span> },
)

/** A link from a paragraph to one of this person's sources. */
const Citation = createReactInlineContentSpec(
  INLINE_CONFIGS.citation,
  { render: (props) => <span className="mark-chip" data-citation={props.inlineContent.props.sourceId}>{props.inlineContent.props.label}</span> },
)

const TAG_COLORS = 6
/** The same tag keeps its colour everywhere. */
const tagColor = (name: string) => [...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % TAG_COLORS

/** A #tag in the text; it also joins the person's groups, so the chart can filter by it. */
const Tag = createReactInlineContentSpec(
  INLINE_CONFIGS.tag,
  { render: (props) => <span className={`tag-chip tag-${tagColor(props.inlineContent.props.name)}`}>{props.inlineContent.props.name}</span> },
)

const schema = BlockNoteSchema.create({ inlineContentSpecs: { ...defaultInlineContentSpecs, mention: Mention, unverified: Unverified, citation: Citation, tag: Tag }, blockSpecs: { ...fileBlockSpecs, pageLink: PageLinkBlock() } })

interface EditorProps {
  personId: string
  onChanged: () => void
  /** The page's headings, each time they change, for its contents. */
  onHeadings?: (headings: Heading[]) => void
  /** A page just created: the cursor starts in its title. */
  focusTitle?: boolean
  /** Somebody typed in the title or the text. */
  onEdited?: () => void
  /** The person's pages, and what can be done with one: the page's own menu, its icon, the pages inside it and the links to pages. */
  pages: PageMeta[]
  actions: PageActions
}

export default function PageEditor({ pageId, ...props }: { pageId: string } & EditorProps) {
  const { canEdit, me } = useApp()
  const { data: page, isError } = useQuery({ queryKey: qk.page(pageId), queryFn: () => api<Page>(`pages/${pageId}`), staleTime: Infinity, gcTime: 0 })
  // Whether pages are edited together on this server (FOLKBRANCH_COLLAB); remembered, so a page opened offline knows it too.
  // A pre-collaboration draft needs the version-checked save queue and its Restore /
  // Compare choice. Keep that editor mounted through the save, then rejoin on next open.
  const [legacyDraft] = useState(() => canEdit && !me.guest && !!loadDraft(pageId, me.id))
  const together = canEdit && !me.guest && !legacyDraft && !activeApiTransport()
  const { data: config, isError: noConfig } = useQuery({ queryKey: qk.syncConfig, queryFn: () => api<{ collab: boolean }>('sync/config').then((c) => { try { localStorage.setItem('fb-collab', c.collab ? '1' : '0') } catch {} return c }), initialData: () => { try { const v = localStorage.getItem('fb-collab'); return v === null ? undefined : { collab: v === '1' } } catch { return undefined } }, staleTime: Infinity, enabled: together })
  if (together && !config && !noConfig) return <div className="h-40" />
  if (together && config?.collab) {
    // Offline, the page's own copy on this device is the page: the server's reading is not needed to edit it.
    if (!page && !isError) return <div className="h-40" />
    return <CollabPage server={page ?? { id: pageId, personId: props.personId, parentPageId: null, title: '', icon: '', position: 0, content: '[]', updatedAt: 0 }} {...props} />
  }
  if (!page) return <div className="h-40" />
  // Not keyed by the page's version: a page read again never rebuilds the editor, which would end what is being typed and its undo.
  return <Editor server={page} {...props} />
}

/** A collaborator's colour: one of the kit's tones, the same for one person everywhere. */
const CURSOR_COLORS = ['#b5552f', '#3f6169', '#3d683a', '#8a5412', '#6b4c9a', '#a33b5c', '#2f6fa3', '#5b6b2f']
const colorOf = (id: string) => CURSOR_COLORS[[...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % CURSOR_COLORS.length]
const noSubscribe = () => () => {}

/** A page edited together (lib/sync/doc-provider.ts): its state from this device and the server, then the editor on it. */
function CollabPage({ server, ...props }: { server: Page } & EditorProps) {
  const { me, t } = useApp()
  // A new generation when the server made the page's state anew: the editor starts over on it (what was typed here is kept aside).
  const [generation, setGeneration] = useState(0)
  const [handle, setHandle] = useState<DocHandle | null>(null)
  useEffect(() => {
    const h = openDoc(server.id, { id: me.id, name: me.name, color: colorOf(me.id) }, () => setGeneration((g) => g + 1))
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the handle owns a connection and a store: made and let go with the effect
    setHandle(h)
    return () => { h.destroy() }
  }, [server.id, generation, me.id, me.name])
  const phase = useSyncExternalStore(handle?.subscribe ?? noSubscribe, () => handle?.phase() ?? 'loading', () => 'loading')
  if (!handle || phase === 'loading') return <div className="h-40" aria-busy="true" />
  if (phase === 'offline-new') return <p role="status" className="px-4 py-6 text-sm text-ink-soft">{t('This page can be edited once you are back online.')}</p>
  return <Editor key={`${server.id}:${generation}`} server={server} collab={handle} {...props} />
}

/** What the paragraph's own menu can do to a paragraph: mark it unverified, give it a source, take the source off. */
const MarkContext = createContext<{ toggle: (id: string) => void; source: (id: string, edit: boolean) => void; remove: (id: string) => void } | null>(null)

/** The three things a paragraph's marks can do, for the paragraph `block`: shared by its drag-handle menu and the toolbar over a selection. */
function MarkEntries({ block }: { block: { id: string; content?: unknown } | undefined }) {
  const { t } = useApp()
  const Menu = useComponentsContext()!.Generic.Menu
  const marks = useContext(MarkContext)
  if (!marks || !block || !Array.isArray(block.content)) return null
  const has = (type: string) => (block.content as { type: string }[]).some((c) => c.type === type)
  return (
    <>
      <Menu.Item className="bn-menu-item" icon={<TriangleAlert size={14} />} checked={has('unverified')} onClick={() => marks.toggle(block.id)}>{t('Mark as unverified')}</Menu.Item>
      <Menu.Item className="bn-menu-item" icon={<Link2 size={14} />} onClick={() => marks.source(block.id, has('citation'))}>{has('citation') ? t('Edit source…') : t('Add source…')}</Menu.Item>
      {has('citation') && <Menu.Item className="bn-menu-item" icon={<Unlink size={14} />} onClick={() => marks.remove(block.id)}>{t('Remove source')}</Menu.Item>}
    </>
  )
}

function MarkItems() {
  const editor = useBlockNoteEditor()
  const hovered = useExtensionState(SideMenuExtension, { editor, selector: (s) => s?.block })
  return <MarkEntries block={hovered ? editor.getBlock(hovered.id) : undefined} />
}

/** In the bar over a selected text: the paragraph's marks, as buttons of their own, because they belong to the paragraph, not to the letters. */
function MarkToolbarButtons() {
  const { t } = useApp()
  const Button = useComponentsContext()!.FormattingToolbar.Button
  const editor = useBlockNoteEditor()
  const marks = useContext(MarkContext)
  const block = editor.getTextCursorPosition().block
  if (!marks || !Array.isArray(block.content)) return null
  const has = (type: string) => (block.content as { type: string }[]).some((c) => c.type === type)
  return (
    <>
      <Button className="bn-button" data-paragraph-mark="unverified" label={t('Mark as unverified')} mainTooltip={t('Mark as unverified')} icon={<TriangleAlert size={16} />} isSelected={has('unverified')} onClick={() => marks.toggle(block.id)} />
      <Button className="bn-button" data-paragraph-mark="source" label={has('citation') ? t('Edit source…') : t('Add source…')} mainTooltip={has('citation') ? t('Edit source…') : t('Add source…')} icon={<Link2 size={16} />} onClick={() => marks.source(block.id, has('citation'))} />
      {has('citation') && <Button className="bn-button" data-paragraph-mark="remove" label={t('Remove source')} mainTooltip={t('Remove source')} icon={<Unlink size={16} />} onClick={() => marks.remove(block.id)} />}
    </>
  )
}

/**
 * Undo and Redo of the typing, at the end of the bar over a selection (the block type stays where people know it): the editor's own history (the same as Ctrl+Z and Ctrl+Shift+Z
 * inside the text, which take back only this person's typing, not the archive's changes).
 */
function UndoRedoToolbarButtons() {
  const Button = useComponentsContext()!.FormattingToolbar.Button
  const editor = useBlockNoteEditor()
  const mac = useMacKeys()
  return (
    <>
      <Button className="bn-button" data-action="undo" label={actionLabel('undo')} mainTooltip={actionHint('undo', undefined, mac)} icon={<ActionIcon action="undo" size={16} />} onClick={() => editor.undo()} />
      <Button className="bn-button" data-action="redo" label={actionLabel('redo')} mainTooltip={actionHint('redo', undefined, mac)} icon={<ActionIcon action="redo" size={16} />} onClick={() => editor.redo()} />
    </>
  )
}

const SelectionToolbar = () => <FormattingToolbar>{[...getFormattingToolbarItems(), <MarkToolbarButtons key="paragraph-marks" />, <UndoRedoToolbarButtons key="undo-redo" />]}</FormattingToolbar>

/** The menu behind a paragraph's drag handle: what BlockNote offers, and the marks. */
function BlockMenu() {
  const dict = useDictionary()
  return (
    <DragHandleMenu>
      <RemoveBlockItem>{dict.drag_handle.delete_menuitem}</RemoveBlockItem>
      <BlockColorsItem>{dict.drag_handle.colors_menuitem}</BlockColorsItem>
      <TableRowHeaderItem>{dict.drag_handle.header_row_menuitem}</TableRowHeaderItem>
      <TableColumnHeaderItem>{dict.drag_handle.header_column_menuitem}</TableColumnHeaderItem>
      <MarkItems />
    </DragHandleMenu>
  )
}

const ParagraphSideMenu = (props: SideMenuProps) => (
  <SideMenu {...props}>
    <AddBlockButton />
    <DragHandleButton {...props} dragHandleMenu={BlockMenu} />
  </SideMenu>
)

/** The body of a save: the text, the version it stands on, and a mark when emptying the page is what the person did. */
const saveBody = (text: { title: string; content: unknown }, base: number | null) => ({ ...text, ...(base === null ? { separate: true } : { baseUpdatedAt: base }), ...(pageWeight(text.content) === 0 ? { intentional: true } : {}) })
/** A request that must survive the tab closing is limited by the browser to 64 KB, counted in bytes: Cyrillic is two a letter. */
const KEEPALIVE_BYTES = 60_000
const bytesOf = (s: string) => new TextEncoder().encode(s).length

function Editor({ server, collab, personId, onChanged, onHeadings, focusTitle, onEdited, pages, actions }: { server: Page; collab?: DocHandle } & EditorProps) {
  const { t, canEdit, lang, graph, focus, openPhoto, notify, me } = useApp()
  const qc = useQueryClient()
  // The page as it was when this editor opened; what the server says later arrives as `server` and is settled below.
  const [page] = useState(server)
  // The same page closed with text still being saved: its queue is still working, and this editor takes it over.
  const [waiting] = useState(() => (canEdit && !collab ? takeQueue(page.id) : undefined))
  // Text that never reached the server (a crash, a closed tab, a failed save) is offered, never put in silently.
  const [offer, setOffer] = useState<Draft | null>(() => {
    if (!canEdit || waiting || collab) return null
    purgeStaleDrafts()
    const kept = loadDraft(page.id, me.id)
    if (!kept) return null
    if (kept.title === page.title && JSON.stringify(kept.content) === JSON.stringify(JSON.parse(page.content))) {
      clearDraft(page.id)
      return null
    }
    return kept
  })
  const resumed = waiting?.peek()
  const yTitle = collab?.doc.getText(DOC_TITLE)
  const [title, setTitle] = useState(yTitle?.toString() ?? resumed?.title ?? page.title)
  const [status, setStatus] = useState<SaveState>({ kind: 'idle' })
  const initial = useMemo(() => {
    const blocks = (resumed?.content as unknown[] | undefined) ?? JSON.parse(page.content)
    return blocks.length ? (decorateBlocks(blocks) as never) : undefined
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  /** The pages the text points at: the other pages inside this one are listed under the title. */
  const [placed, setPlaced] = useState<ReadonlySet<string>>(() => new Set(pageLinksOf(initial ?? [])))

  const options = {
    schema,
    // BlockNote has no Catalan (or most other languages): their page editor reads in English.
    dictionary: (({ ru, en, es }) as Record<string, typeof en>)[lang] ?? en,
    resolveFileUrl: activeApiTransport() ? resolveDemoFileUrl : undefined,
    uploadFile: async (file: File) => {
      const form = new FormData()
      form.set('file', file)
      form.set('personId', personId)
      try {
        const m = await api<Media>('media', { body: form })
        qc.invalidateQueries({ queryKey: qk.mediaOf(personId) })
        return `/api/v1/media/${m.id}/file${m.kind === 'image' ? '?size=medium' : ''}`
      } catch (e) {
        // The block stays an empty "add" placeholder; nothing is saved pointing at a file that never arrived.
        notify(t('Could not upload the file'))
        throw e
      }
    },
  }
  // Edited together: the text is the shared document, cursors and names come from the others, and undo takes back only this person's own typing.
  const editor = useCreateBlockNote(collab
    ? withCollaboration({ ...options, extensions: [pageReferences()], collaboration: { fragment: collab.doc.getXmlFragment(DOC_FRAGMENT), user: { name: me.name, color: colorOf(me.id) }, provider: { awareness: collab.awareness }, showCursorLabels: 'activity' } })
    : { ...options, initialContent: initial })

  const latestTitle = useRef(yTitle?.toString() ?? resumed?.title ?? page.title)
  const savedTitle = useRef(page.title)
  /** Set while the editor is being given the server's text, so that is not taken for something typed. */
  const applying = useRef(false)
  const read = () => ({ title: latestTitle.current, content: editor.document })
  // The queue calls `read` later, never while rendering.
  // eslint-disable-next-line react-hooks/refs
  const [queue] = useState(() => collab ? null : waiting ?? createSaveQueue({
    id: page.id,
    user: me.id,
    base: page.updatedAt,
    baseHash: hashText(page.content),
    read,
    send: async (text, base, ctx) => {
      const body = saveBody(text, base)
      const { updatedAt } = await api<{ updatedAt: number }>(`pages/${page.id}`, { method: 'PATCH', json: body, signal: ctx.signal, keepalive: ctx.keepalive })
      qc.invalidateQueries({ queryKey: qk.history })
      if (text.title !== savedTitle.current) { savedTitle.current = text.title; onChanged() }
      return updatedAt
    },
    // Small enough to go on after the tab is gone (the browser's limit for such a request).
    keepalive: (text) => bytesOf(JSON.stringify(saveBody(text, null))) < KEEPALIVE_BYTES - 200,
    onState: setStatus,
  }))
  const schedule = () => {
    if (applying.current) return
    onEdited?.()
    queue?.change()
  }
  /** The title of a page edited together is part of its document: only the changed middle is replaced, so two people typing in it both keep their letters. */
  const typeTitle = (next: string) => {
    if (!yTitle) return
    const was = yTitle.toString()
    let a = 0
    while (a < was.length && a < next.length && was[a] === next[a]) a++
    let b = 0
    while (b < was.length - a && b < next.length - a && was[was.length - 1 - b] === next[next.length - 1 - b]) b++
    collab!.doc.transact(() => { yTitle.delete(a, was.length - a - b); yTitle.insert(a, next.slice(a, next.length - b)) })
  }
  useEffect(() => {
    if (!yTitle) return
    const seen = () => { const v = yTitle.toString(); latestTitle.current = v; setTitle(v) }
    yTitle.observe(seen)
    return () => yTitle.unobserve(seen)
  }, [yTitle])
  /** The editor shows this text (the server's, or a draft's), and nothing is saved for it. */
  const show = (next: { title: string; content: unknown[] }) => {
    applying.current = true
    try { editor.replaceBlocks(editor.document, (next.content.length ? decorateBlocks(next.content) : [{ type: 'paragraph' }]) as never) } finally { applying.current = false }
    setTitle(next.title)
    latestTitle.current = next.title
    tellHeadings()
    tellPlaced()
  }
  const lastHeadings = useRef('')
  const tellHeadings = () => {
    if (!onHeadings) return
    const list = headingsOf(editor.document)
    const key = JSON.stringify(list)
    if (key !== lastHeadings.current) { lastHeadings.current = key; onHeadings(list) }
  }
  const tellPlaced = () => {
    const ids = pageLinksOf(editor.document)
    setPlaced((old) => (ids.length === old.size && ids.every((id) => old.has(id)) ? old : new Set(ids)))
  }
  useEffect(() => { tellHeadings(); return () => onHeadings?.([]) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const root = useRef<HTMLDivElement>(null)
  const inside = () => !!root.current?.contains(document.activeElement)
  /** The version of the page the server has now, when it is not what this copy stands on and could not be settled quietly. */
  const [theirs, setTheirs] = useState<Page | null>(null)
  const later = useRef<Page | null>(null)
  const [comparing, setComparing] = useState(false)
  const [resolving, setResolving] = useState<'' | 'busy' | 'failed'>('')

  // A move, an icon or a rename from the page list raises the page's version without touching its text.
  useEffect(() => onRebase(page.id, (version, name) => {
    if (!queue) return
    queue.rebase(version)
    if (name !== undefined && !queue.dirty() && !inside()) { setTitle(name); latestTitle.current = name; savedTitle.current = name }
  }), [page.id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!queue) return
    queue.attach({ read, onState: setStatus })
    const untrack = track(queue)
    const online = () => queue.retry()
    const visibility = () => { if (document.hidden) queue.hide(); else queue.retry() }
    // The tab is going away. The draft is written at once; the text is sent with keepalive when it is small enough.
    const hide = () => queue.hide()
    const warn = (e: BeforeUnloadEvent) => {
      if (queue.unsent() || (queue.dirty() && bytesOf(JSON.stringify(saveBody(queue.peek(), null))) >= KEEPALIVE_BYTES)) e.preventDefault()
    }
    window.addEventListener('online', online)
    window.addEventListener('focus', online)
    window.addEventListener('pagehide', hide)
    window.addEventListener('beforeunload', warn)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      window.removeEventListener('online', online)
      window.removeEventListener('focus', online)
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('beforeunload', warn)
      document.removeEventListener('visibilitychange', visibility)
      untrack()
      // Leaving a page, a person or the card must not cost a keystroke: the queue goes on without the editor until it is saved.
      queue.detach()
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // The server's text changed under this editor (an undo, another window, another person). What is typed here is never replaced.
  useEffect(() => {
    // While a save is out, the page changing is most likely that very save: it is settled when the answer is in.
    if (!queue || !canEdit || offer || queue.busy() || server.updatedAt <= queue.version()) return
    // Only the version moved (an icon, a move): the text is the one this copy stands on.
    if (hashText(server.content) === queue.baseHash()) { queue.rebase(server.updatedAt); return }
    if (JSON.stringify(editor.document) === server.content && latestTitle.current === server.title) { queue.setBase(server.updatedAt, server.content); return }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the page changed under unsaved text: the choice is shown
    if (queue.dirty()) { queue.holdForConflict(); setTheirs(server); return }
    // Not typing, and not in the middle of the text: it is refreshed. In the text, it waits for the cursor to leave.
    if (inside()) { later.current = server; return }
    queue.setBase(server.updatedAt, server.content)
    savedTitle.current = server.title
    show({ title: server.title, content: JSON.parse(server.content) })
  }, [server.updatedAt, server.content, status.kind]) // eslint-disable-line react-hooks/exhaustive-deps
  const settleLater = () => {
    const next = later.current
    if (!next || !queue) return
    later.current = null
    if (queue.dirty() || next.updatedAt <= queue.version()) return
    queue.setBase(next.updatedAt, next.content)
    savedTitle.current = next.title
    show({ title: next.title, content: JSON.parse(next.content) })
  }
  // A conflict reported by the server (409) has no copy of theirs yet.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- follows the queue's state
    if (status.kind !== 'conflict' || !queue) { setResolving(''); return }
    let live = true
    api<Page>(`pages/${page.id}`).then((p) => { if (live) setTheirs(p) }).catch(() => {})
    return () => { live = false }
  }, [status.kind, page.id])

  const textFor = async (kind: CopyKind) => {
    const now = queue?.peek() ?? read()
    if (kind === 'json') return JSON.stringify({ title: now.title, content: now.content }, null, 2)
    if (kind === 'markdown') return `# ${now.title}\n\n${await editor.blocksToMarkdownLossy(now.content as never)}`.trim()
    return pageText(now.title, now.content)
  }
  const keepMine = () => { setResolving('busy'); queue?.overwrite() }
  /** Their text is shown; mine is kept as a new page beside this one, and only after that is it dropped from here. */
  const takeTheirs = async () => {
    if (!queue) return
    setResolving('busy')
    try {
      const mine = queue.peek()
      const parent = pages.find((p) => p.id === page.id)?.parentPageId ?? undefined
      const copy = await api<PageMeta>('pages', { json: { personId, title: `${mine.title || t('Untitled')} (${t('my version')})`, parentPageId: parent, content: mine.content } })
      qc.invalidateQueries({ queryKey: qk.pagesOf(personId) })
      qc.invalidateQueries({ queryKey: qk.history })
      const latest = await api<Page>(`pages/${page.id}`)
      queue.discard()
      queue.setBase(latest.updatedAt, latest.content)
      savedTitle.current = latest.title
      show({ title: latest.title, content: JSON.parse(latest.content) })
      setTheirs(null)
      setResolving('')
      notify(t('Your text was kept as a new page: {name}').replace('{name}', copy.title || t('Untitled')))
    } catch {
      setResolving('failed')
    }
  }
  const restoreDraft = () => {
    const d = offer
    if (!d || !queue) return
    // Typed on the page as it is now, or on one whose text is the same: saving it is no conflict. Otherwise it is saved on the version it was typed on, and the server decides.
    const same = d.baseHash === undefined ? d.base === page.updatedAt : d.baseHash === hashText(page.content)
    queue.setBase(same ? page.updatedAt : d.base, undefined, same ? hashText(page.content) : d.baseHash)
    setOffer(null)
    show({ title: d.title, content: d.content as unknown[] })
    onEdited?.()
    queue.change()
  }
  /** The other version is read again when the first reading failed (a bad line), so Compare is never stuck on "Loading". */
  const compare = () => {
    setComparing(true)
    if (!offer && !theirs) api<Page>(`pages/${page.id}`).then(setTheirs).catch(() => {})
  }
  const discardDraft = () => { clearDraft(page.id); setOffer(null) }
  const signIn = () => { window.open('/login', '_blank', 'noopener') }

  const people = useMemo(() => graph.persons.filter((p) => !p.hidden).sort(compareNames), [graph])
  const person = graph.persons.find((p) => p.id === personId)
  const sources = person?.sources ?? []
  const [mentionQuery, setMentionQuery] = useState('')
  const [mentionMore, setMentionMore] = useState(0)
  /** The paragraph a source is being chosen for, and whether it already has one. */
  const [sourceFor, setSourceFor] = useState<{ id: string; edit: boolean } | null>(null)
  const [newSource, setNewSource] = useState('')
  const [linking, setLinking] = useState<string | null>(null)
  const meta = pages.find((p) => p.id === page.id)

  const blockById = (id: string) => {
    const block = editor.getBlock(id)
    return block && Array.isArray(block.content) ? block : null
  }
  const toggleUnverified = (id: string) => {
    const block = blockById(id)
    if (!block) return
    const content = block.content as { type: string }[]
    const next = content.some((c) => c.type === 'unverified') ? content.filter((c) => c.type !== 'unverified') : [...content, { type: 'text', text: ' ', styles: {} }, { type: 'unverified', props: {} }]
    editor.updateBlock(block, { content: next } as never)
  }
  /** Gives the paragraph this source in place of any it had. */
  const cite = (id: string, sourceId: string, label: string) => {
    const block = blockById(id)
    setSourceFor(null)
    if (!block) return
    const rest = (block.content as { type: string }[]).filter((c) => c.type !== 'citation')
    editor.updateBlock(block, { content: [...rest, { type: 'text', text: ' ', styles: {} }, { type: 'citation', props: { sourceId, label } }] } as never)
  }
  const uncite = (id: string) => {
    const block = blockById(id)
    if (!block) return
    editor.updateBlock(block, { content: (block.content as { type: string }[]).filter((c) => c.type !== 'citation') } as never)
  }
  const marks = useMemo(() => ({ toggle: toggleUnverified, source: (id: string, edit: boolean) => setSourceFor({ id, edit }), remove: uncite }), []) // eslint-disable-line react-hooks/exhaustive-deps
  const addTag = (name: string) => {
    editor.insertInlineContent([{ type: 'tag', props: { name } }, ' '])
    if (!person || person.tags.includes(name)) return
    api(`persons/${person.id}`, { method: 'PATCH', json: { tags: [...person.tags, name] } }).then(() => qc.invalidateQueries({ queryKey: qk.graph })).catch(() => notify(t('Could not save')))
  }
  const createSource = async () => {
    const name = newSource.trim()
    if (!name || !person || !sourceFor) return
    const id = newId()
    await api(`persons/${person.id}`, { method: 'PATCH', json: { sources: [...sources, { id, title: name, ref: '', page: '', url: '', reliability: 'copy' }] } })
    qc.invalidateQueries({ queryKey: qk.graph })
    setNewSource('')
    cite(sourceFor.id, id, name)
  }

  /** Puts a page in the text: in place of the empty line the cursor is on, or under the paragraph it is in. */
  const putPageLink = (pageId: string, at?: string) => {
    const block = (at && editor.getBlock(at)) || editor.getTextCursorPosition().block
    const link = { type: 'pageLink', props: { pageId } } as const
    const empty = block.type === 'paragraph' && Array.isArray(block.content) && block.content.every((c) => c.type === 'text' && !c.text.trim())
    if (empty) editor.replaceBlocks([block], [link])
    else editor.insertBlocks([link], block, 'after')
  }
  /** "Page": makes a new page inside this one and puts it in the text. The cursor stays where it is. */
  const newSubPage = async () => {
    const at = editor.getTextCursorPosition().block.id
    try {
      const made = await api<PageMeta>('pages', { json: { personId, title: '', parentPageId: page.id } })
      qc.setQueryData<PageMeta[]>(['pages', personId], (old) => (old && !old.some((p) => p.id === made.id) ? [...old, made] : old))
      qc.invalidateQueries({ queryKey: qk.pagesOf(personId) })
      qc.invalidateQueries({ queryKey: qk.history })
      putPageLink(made.id, at)
    } catch {
      notify(t('Could not save'))
    }
  }
  const slashItems = async (query: string) => filterSuggestionItems([
    ...withLucide(getDefaultReactSlashMenuItems(editor)),
    { title: t('Page'), aliases: ['page', 'subpage', 'страница'], group: t('Pages'), icon: <FilePlus2 size={18} />, onItemClick: () => { void newSubPage() } },
    { title: t('Link to page'), aliases: ['link', 'page', 'ссылка'], group: t('Pages'), icon: <FileSymlink size={18} />, onItemClick: () => setLinking(editor.getTextCursorPosition().block.id) },
  ], query)

  const gutter = canEdit ? 'pl-14 pr-5 [@media(hover:none)]:px-4' : 'px-4'
  return (
    <div
      ref={root}
      className={canEdit ? '' : 'page-read'}
      onBlur={(e) => {
        // The cursor left the page: what is typed goes now, not after the pause; and a text that waited for the cursor to leave is shown.
        if (root.current?.contains(e.relatedTarget as Node | null)) return
        queue?.flush()
        settleLater()
      }}
      onClick={(e) => {
        const el = e.target as HTMLElement
        const mention = el.closest<HTMLElement>('[data-mention]')?.dataset.mention
        if (mention) focus(mention, { center: true })
        const cited = sources.find((s) => s.id === el.closest<HTMLElement>('[data-citation]')?.dataset.citation)
        if (cited && /^https?:\/\//.test(cited.url)) window.open(cited.url, '_blank', 'noopener,noreferrer')
        const href = el.closest<HTMLAnchorElement>('.bn-editor a')?.href
        if (href && /^https?:\/\//.test(href)) {
          e.preventDefault()
          window.open(href, '_blank', 'noopener,noreferrer')
        }
      }}
      onDoubleClick={(e) => {
        // The photo in the text is the same file with the same tags, so it opens the same viewer.
        const img = (e.target as HTMLElement).closest('img')
        const id = img?.getAttribute('src')?.match(/\/api\/v1\/media\/([^/]+)\/file/)?.[1]
        if (id) openPhoto(id)
      }}
    >
      {offer && <DraftOffer at={offer.at} newer={offer.base < page.updatedAt && offer.baseHash !== hashText(page.content)} onRestore={restoreDraft} onDiscard={discardDraft} onCompare={compare} />}
      <div data-page-head="" className={`flex items-start gap-1 pb-2 pt-4 font-serif text-[1.9rem] font-medium leading-[1.15] @lg/pages:text-[2.4rem] ${canEdit ? 'pl-12 pr-3 [@media(hover:none)]:px-3' : 'px-3'}`}>
        <PageIconButton size="title" icon={meta?.icon} canEdit={canEdit && !!meta} onPick={(icon) => meta && actions.icon(meta, icon)} />
        <div className="min-w-0 flex-1">
          {canEdit
            ? <GrowText value={title} maxLength={1000} data-page-title="" autoFocus={focusTitle} aria-label={t('Title_name')} placeholder={t('Untitled')} readOnly={!!offer} onChange={(e) => { setTitle(e.target.value); latestTitle.current = e.target.value; if (collab) { typeTitle(e.target.value); onEdited?.() } else schedule() }} onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault() }} />
            : <ReadText value={title} />}
        </div>
        {collab && <Collaborators awareness={collab.awareness} />}
        {canEdit && meta && <PageMenu page={meta} pages={pages} actions={actions} align="end" onRename={() => { actions.focusTitle() }} className={() => 'mt-[.2em] size-8 flex-none text-base'} />}
      </div>
      {meta && <SubPages pages={pages} page={meta} placed={placed} onOpen={actions.open} onAdd={(parent) => actions.add(parent)} className={gutter} />}
      <PageLinkContext.Provider value={{ pages, open: actions.open }}>
        <MarkContext.Provider value={marks}>
          <BlockNoteView
            editor={editor}
            editable={canEdit && !offer}
            theme="light"
            slashMenu={false}
            sideMenu={false}
            formattingToolbar={false}
            linkToolbar={false}
            filePanel={false}
            tableHandles={false}
            emojiPicker={false}
            comments={false}
            onChange={() => { schedule(); tellHeadings(); tellPlaced() }}
          >
            {/* BlockNote's own interface, drawn with the app's one icon set (components/editor-icons.tsx). */}
            <ComponentsContext.Provider value={lucideComponents}>
              <BlockNoteDefaultUI formattingToolbar={false} linkToolbar filePanel tableHandles slashMenu={false} sideMenu={false} emojiPicker={false} comments={false} />
              <SuggestionMenuController triggerCharacter="/" getItems={slashItems} />
              <SideMenuController sideMenu={ParagraphSideMenu} floatingUIOptions={{ useFloatingOptions: { middleware: [alignToFirstLine as never] } }} />
              <FormattingToolbarController formattingToolbar={SelectionToolbar} />
            <SuggestionMenuController
              triggerCharacter="#"
              getItems={async (query) => {
                const known = [...new Set(graph.persons.flatMap((p) => shownTags(p.tags)))].sort()
                const fresh = query.trim() && !known.some((x) => x.toLowerCase() === query.trim().toLowerCase()) ? [query.trim()] : []
                return [...filterSuggestionItems(known.map((name) => ({ title: name, onItemClick: () => addTag(name) })), query), ...fresh.map((name) => ({ title: `${t('New tag')}: ${name}`, onItemClick: () => addTag(name) }))]
              }}
            />
            <MentionQuery.Provider value={mentionQuery}>
              <MentionMore.Provider value={mentionMore}>
              <SuggestionMenuController
                triggerCharacter="@"
                suggestionMenuComponent={MentionMenu as never}
                getItems={async (query): Promise<MentionItem[]> => {
                  setMentionQuery(query)
                  const found = matchPages(pages, page.id, query, t('Untitled'))
                  setMentionMore(found.more)
                  return [
                    ...findByName(people, query).map((p): MentionItem => ({
                      title: personName(p) || t('Untitled'),
                      person: p,
                      onItemClick: () => editor.insertInlineContent([{ type: 'mention', props: { personId: p.id, label: personName(p) } }, ' ']),
                    })),
                    // The same link "Link to page" puts in: the block that holds only the page's id.
                    ...found.shown.map((m): MentionItem => ({ title: m.page.title || t('Untitled'), page: m.page, path: m.path, onItemClick: () => putPageLink(m.page.id) })),
                  ]
                }}
              />
              </MentionMore.Provider>
            </MentionQuery.Provider>
            </ComponentsContext.Provider>
          </BlockNoteView>
        </MarkContext.Provider>
      </PageLinkContext.Provider>
      <LinkToPageDialog open={linking !== null} onOpenChange={(o) => { if (!o) setLinking(null) }} pages={pages} current={page.id} onPick={(id) => { putPageLink(id, linking ?? undefined); setLinking(null) }} />
      <Dialog open={sourceFor !== null} onOpenChange={(o) => { if (!o) setSourceFor(null) }}>
        <DialogContent className="max-w-sm gap-2 text-sm" onCloseAutoFocus={(e) => e.preventDefault()}>
          <DialogTitle className="text-base">{sourceFor?.edit ? t('Edit source…') : t('Add source…')}</DialogTitle>
          <div className="flex max-h-[min(320px,45dvh)] flex-col gap-1 overflow-auto">
            {sources.filter((s) => s.id).map((s) => <Button variant="bare" key={s.id} className="break-anywhere rounded px-2 py-1.5 text-left hover:bg-muted" onClick={() => sourceFor && cite(sourceFor.id, s.id!, s.title || t('Untitled'))}>{s.title || t('Untitled')}</Button>)}
            {!sources.some((s) => s.id) && <p className="px-2 py-1 text-xs text-ink-faint">{t('This person has no sources yet')}</p>}
          </div>
          <form className="flex gap-1 border-t border-border pt-2" onSubmit={(e) => { e.preventDefault(); createSource() }}>
            <div className="min-w-0 flex-1"><Input value={newSource} onChange={(e) => setNewSource(e.target.value)} placeholder={t('New source')} aria-label={t('New source')} /></div>
            <Button type="submit" variant="secondary" className="flex-none" disabled={!newSource.trim()}>{t('Add')}</Button>
          </form>
        </DialogContent>
      </Dialog>
      {canEdit && queue && (
        <SaveStatus state={status} onRetry={() => queue.retry(true)} onSignIn={signIn} textFor={textFor}>
          {status.kind === 'conflict' && <ConflictPanel busy={resolving === 'busy'} failed={resolving === 'failed'} onKeepMine={keepMine} onUseTheirs={() => void takeTheirs()} onCompare={compare} />}
        </SaveStatus>
      )}
      <CompareDialog
        open={comparing}
        onOpenChange={setComparing}
        mine={offer ? { title: offer.title, content: offer.content } : queue?.peek() ?? { title, content: [] }}
        theirs={offer ? { title: page.title, content: JSON.parse(page.content) } : theirs ? { title: theirs.title, content: JSON.parse(theirs.content) } : null}
        mineLabel={offer ? t('Unsaved text') : t('Mine')}
        theirsLabel={offer ? t('On the page now') : t('Theirs')}
      />
    </div>
  )
}
