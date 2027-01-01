'use client'
// One page open in the editor: the BlockNote view, its title, and everything that saves what is typed. The hooks run in
// this order on purpose: their effects do.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { ru, en, es, fr, it, pl, de, uk, pt } from '@blocknote/core/locales'
import { ca } from './dictionary-ca'
import { BlockNoteDefaultUI, SideMenuController, ComponentsContext, useCreateBlockNote } from '@blocknote/react'
import { BlockNoteView } from '@blocknote/mantine'
import { withCollaboration } from '@blocknote/core/yjs'
import '@blocknote/core/fonts/inter.css'
import '@blocknote/mantine/style.css'
import '../page-editor.css'
import { useFitWords } from '@/components/hooks/use-fit-words'
import { activeApiTransport } from '@/lib/api-transport'
import { resolveDemoFileUrl } from '@/lib/browser-demo/media-url'
import { api, useApp } from '@/lib/client'
import { hashText } from '@/lib/autosave'
import { decorateBlocks } from '@/lib/linkify'
import { pageReferences } from '@/lib/page-decorations'
import { qk } from '@/lib/query-keys'
import type { SaveState } from '@/lib/save-queue'
import type { DocHandle } from '@/lib/sync/doc-provider'
import { DOC_FRAGMENT, DOC_TITLE } from '@/lib/page-schema'
import type { Media, Page } from '@/lib/types'
import { betweenLineAndKeyboard, useCaretAboveKeyboard, useKeyboardUp } from '../editor-keyboard'
import { alignToFirstLine } from '../editor-first-line'
import { lucideComponents } from '../editor-icons'
import { LinkToPageDialog, PageLinkContext } from '../page-link-block'
import { CompareDialog, ConflictPanel, DraftOffer, SaveStatus } from '../save-status'
import { ParagraphSideMenu } from './block-menu'
import { EditorTypes, OpenTypes } from './block-types'
import { cursorColor } from '@/lib/sync/cursor-color'
import type { EditorProps } from './editor-props'
import { MarkContext } from './mark-menu'
import { PageHead } from './page-head'
import { schema } from './schema'
import { SourceDialog } from './source-dialog'
import { SuggestionMenus } from './suggestion-menus'
import { textClick, textDoubleClick } from './text-clicks'
import { TextToolbar } from './toolbar'
import { useKeptText } from './use-kept-text'
import { usePageLinks } from './use-page-links'
import { useParagraphMarks } from './use-paragraph-marks'
import { useSaveQueue } from './use-save-queue'
import { useServerChanges } from './use-server-changes'
import { useShownText } from './use-shown-text'
import { useTextChoices } from './use-text-choices'

/** The medium copy of a photo is at most this wide and tall (lib/ops/media.ts). */
const MEDIUM = 1600

/** Keeps each picture's place before it comes, so the text under it does not move when it does. */
function PicturePlaces({ pictures }: { pictures?: Page['pictures'] }) {
  const css = Object.entries(pictures ?? {}).map(([id, [w, h]]) => `.bn-visual-media[src*="/media/${id}/"] { aspect-ratio: ${w} / ${h}; width: ${Math.round(w * Math.min(1, MEDIUM / Math.max(w, h)))}px; }`).join('\n')
  return css ? <style>{css}</style> : null
}

/** Puts a file chosen or pasted into the page among the person's photos and documents, and answers with its address. */
function uploadInto(personId: string, qc: QueryClient, notify: (text: string) => void, t: (key: string) => string) {
  return async (file: File) => {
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
  }
}

export function Editor({ server, collab, personId, onChanged, onHeadings, focusTitle, onEdited, pages, actions, pageMenu = true, tools, onTitle, phone = false, onList, contents }: { server: Page; collab?: DocHandle } & EditorProps) {
  const { t, canEdit, lang, graph, focus, openPhoto, notify, me } = useApp()
  const qc = useQueryClient()
  // The page as it was when this editor opened; what the server says later arrives as `server` and is settled below.
  const [page] = useState(server)
  const { waiting, offer, setOffer, resumed } = useKeptText(page, { canEdit, collab, userId: me.id })
  const yTitle = collab?.doc.getText(DOC_TITLE)
  const [title, setTitle] = useState(yTitle?.toString() ?? resumed?.title ?? page.title)
  const [status, setStatus] = useState<SaveState>({ kind: 'idle' })
  useEffect(() => { onTitle?.(title) }, [title]) // eslint-disable-line react-hooks/exhaustive-deps
  const [sourceBody] = useState<unknown[]>(() => (resumed?.content as unknown[] | undefined) ?? JSON.parse(page.content))
  const initial = useMemo(() => {
    const blocks = sourceBody
    return blocks.length ? (decorateBlocks(blocks) as never) : undefined
  }, [sourceBody])

  const options = {
    schema,
    // What a screen reader calls the box the page is written in; without it the editor had no name at all.
    domAttributes: { editor: { 'aria-label': t('Page text') } },
    dictionary: (({ ru, en, es, fr, it, pl, de, uk, 'pt-BR': pt, ca }) as Record<string, typeof en>)[lang] ?? en,
    resolveFileUrl: activeApiTransport() ? resolveDemoFileUrl : undefined,
    uploadFile: uploadInto(personId, qc, notify, t),
  }
  // Edited together: the text is the shared document, cursors and names come from the others, and undo takes back only this person's own typing.
  const editor = useCreateBlockNote(collab
    ? withCollaboration({ ...options, extensions: [pageReferences()], collaboration: { fragment: collab.doc.getXmlFragment(DOC_FRAGMENT), user: { name: me.name, color: cursorColor(me.id) }, provider: { awareness: collab.awareness }, showCursorLabels: 'activity' } })
    : { ...options, initialContent: initial })

  const shown = useShownText({ editor, collab, yTitle, firstTitle: yTitle?.toString() ?? resumed?.title ?? page.title, pageTitle: page.title, setTitle, sourceBody, initial, onHeadings })
  const { placed, latestTitleRef, applyingRef, originalBodyRef, typeTitle, tellHeadings, tellPlaced } = shown
  const queue = useSaveQueue({ page, collab, waiting, userId: me.id, text: shown, setStatus, qc, onChanged })
  const schedule = () => {
    if (applyingRef.current) return
    onEdited?.()
    queue?.change()
  }

  /** Enter in the title goes on to the text, as in every notes app: on a tablet the first line may be under the keyboard, out of a finger's reach. */
  const intoText = () => {
    if (offer) return
    editor.focus()
    try { editor.setTextCursorPosition(editor.document[0], 'start') } catch {}
  }

  const root = useRef<HTMLDivElement>(null)
  const titleBox = useRef<HTMLDivElement>(null)
  useFitWords(titleBox, title || t('Untitled'))
  // A touch screen's keyboard never hides the line being typed (components/editor-keyboard.ts).
  useCaretAboveKeyboard(editor as never, root)
  const changes = useServerChanges({ page, server, queue, editor, text: shown, offer, canEdit, status, setStatus, setTitle, root })
  const { theirs, settleLater, comparing, setComparing, resolving } = changes
  const { textFor, keepMine, takeTheirs, restoreDraft, compare, discardDraft, signIn } = useTextChoices({ page, queue, editor, text: shown, server: changes, offer, setOffer, pages, personId, userId: me.id, qc, notify, t, onEdited })

  const marking = useParagraphMarks({ editor, graph, personId, qc, notify, t })
  const { people, sources, marks, addTag } = marking
  const meta = pages.find((p) => p.id === page.id)
  const { linking, setLinking, putPageLink, pageItems } = usePageLinks({ editor, pageId: page.id, personId, qc, notify, t })
  // A touch selection has system controls beside it. Dock at the farther edge of the visible card.
  const touchBar = {
    name: 'touchBar',
    fn: ({ rects }: { rects: { reference: { y: number }; floating: { width: number; height: number } } }) => {
      const card = editor.domElement?.closest('aside.panel')?.getBoundingClientRect()
      const vv = window.visualViewport
      const top = Math.max(card?.top ?? 0, vv?.offsetTop ?? 0) + 8
      const bottom = Math.min(card?.bottom ?? Infinity, (vv?.offsetTop ?? 0) + (vv?.height ?? window.innerHeight)) - 8
      const left = Math.max(card?.left ?? 0, vv?.offsetLeft ?? 0)
      const right = Math.min(card?.right ?? Infinity, (vv?.offsetLeft ?? 0) + (vv?.width ?? window.innerWidth))
      return { x: (left + right - rects.floating.width) / 2, y: rects.reference.y > (top + bottom) / 2 ? top : bottom - rects.floating.height }
    },
  }
  const [typeIds, setTypeIds] = useState<string[] | null>(null)

  const [touch] = useState(() => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches)
  const keyboard = useKeyboardUp() && touch
  const menuPlace = keyboard ? { useFloatingOptions: { middleware: [betweenLineAndKeyboard as never] } } : undefined
  const gutter = canEdit ? 'pl-14 pr-5 [@media(hover:none)_and_(max-width:699px)]:px-4' : 'px-4'
  return (
    <div
      ref={root}
      className={canEdit ? 'page-editor' : 'page-editor page-read'}
      onBlur={(e) => {
        // The cursor left the page: what is typed goes now, not after the pause; and a text that waited for the cursor to leave is shown.
        if (root.current?.contains(e.relatedTarget as Node | null)) return
        queue?.flush()
        settleLater()
      }}
      onClick={(e) => textClick(e, sources, focus)}
      onDoubleClick={(e) => textDoubleClick(e, openPhoto)}
    >
      {offer && <DraftOffer at={offer.at} newer={offer.base < page.updatedAt && offer.baseHash !== hashText(page.content)} onRestore={restoreDraft} onDiscard={discardDraft} onCompare={compare} />}
      <PageHead title={title} meta={meta} pages={pages} actions={actions} collab={collab} titleBox={titleBox} placed={placed} gutter={gutter} focusTitle={focusTitle} pageMenu={pageMenu} tools={tools} phone={phone} onList={onList} contents={contents} readOnly={!!offer}
        onTitle={(value) => { setTitle(value); latestTitleRef.current = value; if (collab) { typeTitle(value); onEdited?.() } else schedule() }} onEnter={intoText} />
      <PageLinkContext.Provider value={{ pages, open: actions.open }}>
        <MarkContext.Provider value={marks}>
          <PicturePlaces pictures={page.pictures} />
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
            onChange={() => { if (!applyingRef.current) originalBodyRef.current = undefined; schedule(); tellHeadings(); tellPlaced() }}
          >
            {/* BlockNote's own interface, drawn with the app's one icon set (components/editor-icons.tsx). */}
            <OpenTypes.Provider value={setTypeIds}><ComponentsContext.Provider value={lucideComponents}>
              <BlockNoteDefaultUI formattingToolbar={false} linkToolbar filePanel tableHandles slashMenu={false} sideMenu={false} emojiPicker={false} comments={false} />
              <EditorTypes ids={typeIds} close={() => setTypeIds(null)} pages={pageItems} />
              {/* Under a finger on a phone the handle has no margin to stand in: see BlockButtons. */}
              {!(phone && touch) && <SideMenuController sideMenu={ParagraphSideMenu} floatingUIOptions={{ useFloatingOptions: { middleware: [alignToFirstLine as never] } }} />}
              <TextToolbar up={keyboard} floatingUIOptions={touch ? { useFloatingOptions: { strategy: 'fixed', middleware: [touchBar] } } : undefined} />
              <SuggestionMenus editor={editor} graph={graph} people={people} pages={pages} pageId={page.id} floatingUIOptions={menuPlace} addTag={addTag} putPageLink={putPageLink} t={t} />
            </ComponentsContext.Provider></OpenTypes.Provider>
          </BlockNoteView>
        </MarkContext.Provider>
      </PageLinkContext.Provider>
      <LinkToPageDialog open={linking !== null} onOpenChange={(o) => { if (!o) setLinking(null) }} pages={pages} current={page.id} onPick={(id) => { putPageLink(id, linking ?? undefined); setLinking(null) }} />
      <SourceDialog marks={marking} />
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
