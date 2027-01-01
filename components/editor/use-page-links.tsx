'use client'
// Putting a page in the text, and "Page" in the slash menu, which makes a new one inside this page.
import { useState } from 'react'
import { FilePlus2, FileSymlink } from 'lucide-react'
import type { QueryClient } from '@tanstack/react-query'
import { api } from '@/lib/client'
import { qk } from '@/lib/query-keys'
import type { PageMeta } from '@/lib/types'
import type { schema } from './schema'

export interface PageLinksInput { editor: typeof schema.BlockNoteEditor; pageId: string; personId: string; qc: QueryClient; notify: (text: string) => void; t: (phrase: string) => string }

export function usePageLinks({ editor, pageId: current, personId, qc, notify, t }: PageLinksInput) {
  const [linking, setLinking] = useState<string | null>(null)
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
      const made = await api<PageMeta>('pages', { json: { personId, title: '', parentPageId: current } })
      qc.setQueryData<PageMeta[]>(['pages', personId], (old) => (old && !old.some((p) => p.id === made.id) ? [...old, made] : old))
      qc.invalidateQueries({ queryKey: qk.pagesOf(personId) })
      qc.invalidateQueries({ queryKey: qk.history })
      putPageLink(made.id, at)
    } catch {
      notify(t('Could not save'))
    }
  }
  const pageItems = [
    { title: t('Page'), aliases: ['page', 'subpage', 'страница'], group: t('Pages'), icon: <FilePlus2 size={18} />, onItemClick: () => { void newSubPage() } },
    { title: t('Link to page'), aliases: ['link', 'page', 'ссылка'], group: t('Pages'), icon: <FileSymlink size={18} />, onItemClick: () => setLinking(editor.getTextCursorPosition().block.id) },
  ]
  return { linking, setLinking, putPageLink, pageItems }
}
