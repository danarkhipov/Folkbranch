'use client'
// What happens to the page while it is open here: a rename from the list, the tab leaving, the server's text changing
// under this one, and a conflict. What is typed here is never replaced (docs/EDITOR-SAVE.md).
import { useEffect, useRef, useState, type RefObject } from 'react'
import { api } from '@/lib/client'
import { hashText, onRebase, type Draft } from '@/lib/autosave'
import { track, type SaveState } from '@/lib/save-queue'
import type { Page } from '@/lib/types'
import { bytesOf, KEEPALIVE_BYTES, saveBody } from './save-body'
import type { schema } from './schema'
import type { PageQueue } from './use-save-queue'
import type { ShownText } from './use-shown-text'

export interface ServerChangesInput {
  page: Page
  server: Page
  queue: PageQueue
  editor: typeof schema.BlockNoteEditor
  text: ShownText
  offer: Draft | null
  canEdit: boolean
  status: SaveState
  setStatus: (status: SaveState) => void
  setTitle: (title: string) => void
  root: RefObject<HTMLDivElement | null>
}

export function useServerChanges({ page, server, queue, editor, text, offer, canEdit, status, setStatus, setTitle, root }: ServerChangesInput) {
  const { latestTitleRef, savedTitleRef, read, show } = text
  const inside = () => !!root.current?.contains(document.activeElement)
  /** The version of the page the server has now, when it is not what this copy stands on and could not be settled quietly. */
  const [theirs, setTheirs] = useState<Page | null>(null)
  const laterRef = useRef<Page | null>(null)
  const [comparing, setComparing] = useState(false)
  const [resolving, setResolving] = useState<'' | 'busy' | 'failed'>('')

  // A move, an icon or a rename from the page list raises the page's version without touching its text.
  useEffect(() => onRebase(page.id, ({ updatedAt: version, previous, previousTitle, title: name }) => {
    // A shared document incorporates external renames from the server exactly once.
    if (name !== undefined && latestTitleRef.current !== previousTitle && latestTitleRef.current !== name) return
    if (!queue || queue.version() !== previous) return
    queue.rebase(version)
    if (name !== undefined && !queue.dirty() && !inside()) { setTitle(name); latestTitleRef.current = name; savedTitleRef.current = name }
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
    if (hashText(server.content) === queue.baseHash() && server.title === savedTitleRef.current) { queue.rebase(server.updatedAt); return }
    if (JSON.stringify(editor.document) === server.content && latestTitleRef.current === server.title) { queue.setBase(server.updatedAt, server.content); return }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the page changed under unsaved text: the choice is shown
    if (queue.dirty()) { queue.holdForConflict(); setTheirs(server); return }
    // Not typing, and not in the middle of the text: it is refreshed. In the text, it waits for the cursor to leave.
    if (inside()) { laterRef.current = server; return }
    queue.setBase(server.updatedAt, server.content)
    savedTitleRef.current = server.title
    show({ title: server.title, content: JSON.parse(server.content) })
  }, [server.updatedAt, server.content, status.kind]) // eslint-disable-line react-hooks/exhaustive-deps
  const settleLater = () => {
    const next = laterRef.current
    if (!next || !queue) return
    laterRef.current = null
    if (queue.dirty() || next.updatedAt <= queue.version()) return
    queue.setBase(next.updatedAt, next.content)
    savedTitleRef.current = next.title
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
  return { theirs, setTheirs, settleLater, comparing, setComparing, resolving, setResolving }
}
