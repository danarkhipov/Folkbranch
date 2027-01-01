'use client'
// The choices a person makes about their text: copy it out, keep theirs or mine, bring back a draft, compare.
import type { QueryClient } from '@tanstack/react-query'
import { api } from '@/lib/client'
import { clearDraft, hashText, type Draft } from '@/lib/autosave'
import { pageText } from '@/lib/page-text'
import { qk } from '@/lib/query-keys'
import type { Page, PageMeta } from '@/lib/types'
import type { CopyKind } from '../save-status'
import type { schema } from './schema'
import type { PageQueue } from './use-save-queue'
import type { useServerChanges } from './use-server-changes'
import type { ShownText } from './use-shown-text'

export interface ChoicesInput {
  page: Page
  queue: PageQueue
  editor: typeof schema.BlockNoteEditor
  text: ShownText
  server: ReturnType<typeof useServerChanges>
  offer: Draft | null
  setOffer: (draft: Draft | null) => void
  pages: PageMeta[]
  personId: string
  userId: string
  qc: QueryClient
  notify: (text: string) => void
  t: (phrase: string) => string
  onEdited?: () => void
}

export function useTextChoices({ page, queue, editor, text, server, offer, setOffer, pages, personId, userId, qc, notify, t, onEdited }: ChoicesInput) {
  const { read, savedTitleRef, show } = text
  const { theirs, setTheirs, setComparing, setResolving } = server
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
      let mine = queue.peek()
      const title = (text: string) => `${text || t('Untitled')} (${t('my version')})`
      const parent = pages.find((p) => p.id === page.id)?.parentPageId ?? undefined
      const copy = await api<PageMeta>('pages', { json: { personId, title: title(mine.title), parentPageId: parent, content: mine.content } })
      qc.invalidateQueries({ queryKey: qk.pagesOf(personId) })
      qc.invalidateQueries({ queryKey: qk.history })
      const latest = await api<Page>(`pages/${page.id}`)
      // Typed while the copy was being made: into the copy too, before anything is dropped here.
      for (let now = queue.peek(); now.title !== mine.title || JSON.stringify(now.content) !== JSON.stringify(mine.content); now = queue.peek()) {
        mine = now
        await api(`pages/${copy.id}`, { method: 'PATCH', json: { title: title(now.title), content: now.content, intentional: true } })
      }
      queue.discard()
      queue.setBase(latest.updatedAt, latest.content)
      savedTitleRef.current = latest.title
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
  const discardDraft = () => { clearDraft(page.id, userId); setOffer(null) }
  const signIn = () => { window.open('/login', '_blank', 'noopener') }
  return { textFor, keepMine, takeTheirs, restoreDraft, compare, discardDraft, signIn }
}
