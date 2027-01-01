'use client'
// A person's page in the editor: the one entry of this folder (README.md). Which way it is edited is chosen here (with
// others, through the shared document; or alone, through the save queue), then `editor.tsx` draws it.
import { useEffect, useState, useSyncExternalStore } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api, useApp } from '@/lib/client'
import { loadDraft } from '@/lib/autosave'
import { activeApiTransport } from '@/lib/api-transport'
import { qk } from '@/lib/query-keys'
import { openDoc, type DocHandle } from '@/lib/sync/doc-provider'
import type { Page } from '@/lib/types'
import { NoAnswer } from '@/components/ui/no-answer'
import { Editor } from './editor'
import { cursorColor } from '@/lib/sync/cursor-color'
import type { EditorProps } from './editor-props'

export default function PageEditor({ pageId, ...props }: { pageId: string } & EditorProps) {
  const { canEdit, me } = useApp()
  const asked = useQuery({ queryKey: qk.page(pageId), queryFn: () => api<Page>(`pages/${pageId}`), staleTime: Infinity, gcTime: 0 })
  const { data: page, isError } = asked
  // Whether pages are edited together on this server (FOLKBRANCH_COLLAB); remembered, so a page opened offline knows it too.
  // A pre-collaboration draft needs the version-checked save queue and its Restore /
  // Compare choice. Keep that editor mounted through the save, then rejoin on next open.
  const [legacyDraft] = useState(() => canEdit && !!loadDraft(pageId, me.id))
  const together = canEdit && !legacyDraft && !activeApiTransport()
  const configAsked = useQuery({ queryKey: qk.syncConfig, queryFn: () => api<{ collab: boolean }>('sync/config').then((c) => { try { localStorage.setItem('fb-collab', c.collab ? '1' : '0') } catch {} return c }), initialData: () => { try { const v = localStorage.getItem('fb-collab'); return v === null ? undefined : { collab: v === '1' } } catch { return undefined } }, staleTime: Infinity, enabled: together })
  const { data: config, isError: noConfig } = configAsked
  const waiting = (query: typeof asked | typeof configAsked) => <div className="min-h-40 px-4 py-1.5"><div className="flex min-h-11 items-center justify-end">{props.tools}</div><NoAnswer query={query} shape="text" /></div>
  if (together && !config && !noConfig) return waiting(configAsked)
  if (together && config?.collab) {
    // Offline, the page's own copy on this device is the page: the server's reading is not needed to edit it.
    if (!page && !isError) return waiting(asked)
    return <CollabPage server={page ?? { id: pageId, personId: props.personId, parentPageId: null, title: '', icon: '', position: 0, content: '[]', updatedAt: 0 }} {...props} />
  }
  if (!page) return waiting(asked)
  // Not keyed by the page's version: a page read again never rebuilds the editor, which would end what is being typed and its undo.
  return <Editor server={page} {...props} />
}

const noSubscribe = () => () => {}

/** A page edited together (lib/sync/doc-provider.ts): its state from this device and the server, then the editor on it. */
function CollabPage({ server, ...props }: { server: Page } & EditorProps) {
  const { me, t } = useApp()
  // A new generation when the server made the page's state anew: the editor starts over on it (what was typed here is kept aside).
  const [generation, setGeneration] = useState(0)
  const opening = `${me.id}:${server.id}:${generation}`
  // One editor for one document: a handle of an earlier opening is already let go, and an editor on it would take words nobody saves.
  const [opened, setOpened] = useState<{ opening: string; handle: DocHandle } | null>(null)
  const handle = opened?.opening === opening ? opened.handle : null
  useEffect(() => {
    const h = openDoc(server.id, { id: me.id, name: me.name, color: cursorColor(me.id) }, () => setGeneration((g) => g + 1), { personId: server.personId })
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the handle owns a connection and a store: made and let go with the effect
    setOpened({ opening, handle: h })
    return () => { h.destroy() }
    // Not `me.name`: the others see the account's name from the server, and renaming oneself must not take the document from under the editor.
  }, [opening]) // eslint-disable-line react-hooks/exhaustive-deps
  const phase = useSyncExternalStore(handle?.subscribe ?? noSubscribe, () => handle?.phase() ?? 'loading', () => 'loading')
  if (!handle || phase === 'loading') return <div className="flex h-40 justify-end px-3 pt-1.5" aria-busy="true">{props.tools}</div>
  if (phase === 'offline-new') return <div className="px-4 py-1.5"><div className="flex min-h-11 items-center justify-end">{props.tools}</div><p role="status" className="text-sm text-ink-soft">{t('This page can be edited once you are back online.')}</p></div>
  if (phase === 'gone') return <div className="px-4 py-1.5"><div className="flex min-h-11 items-center justify-end">{props.tools}</div><p role="status" className="text-sm text-ink-soft">{t('This page was deleted.')}</p></div>
  return <Editor key={opening} server={server} collab={handle} {...props} />
}
