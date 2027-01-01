'use client'
// The text the editor shows, apart from what is typed: the title (its own field, or part of the shared document), what
// is read from the editor for saving, and putting the server's text or a draft's into it without saving it again.
import { useEffect, useRef, useState } from 'react'
import { decorateBlocks } from '@/lib/linkify'
import { pageLinksOf } from '@/lib/page-links'
import { headingsOf, type Heading } from '@/lib/page-tree'
import type { DocHandle } from '@/lib/sync/doc-provider'
import type { schema } from './schema'

type BlockEditor = typeof schema.BlockNoteEditor

export interface ShownTextInput {
  editor: BlockEditor
  collab?: DocHandle
  yTitle: ReturnType<DocHandle['doc']['getText']> | undefined
  /** The title the editor opens with, and the saved one. */
  firstTitle: string
  pageTitle: string
  setTitle: (title: string) => void
  sourceBody: unknown[]
  initial: unknown
  onHeadings?: (headings: Heading[]) => void
}

export function useShownText({ editor, collab, yTitle, firstTitle, pageTitle, setTitle, sourceBody, initial, onHeadings }: ShownTextInput) {
  /** The pages the text points at: the other pages inside this one are listed under the title. */
  const [placed, setPlaced] = useState<ReadonlySet<string>>(() => new Set(pageLinksOf((initial ?? []) as never)))
  const latestTitleRef = useRef(firstTitle)
  const savedTitleRef = useRef(pageTitle)
  /** Set while the editor is being given the server's text, so that is not taken for something typed. */
  const applyingRef = useRef(false)
  // Keep the source JSON for a title-only edit. Display links and BlockNote defaults are not edits.
  const originalBodyRef = useRef<unknown[] | undefined>(sourceBody)
  const read = () => ({ title: latestTitleRef.current, content: originalBodyRef.current ?? editor.document })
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
    const seen = () => { const v = yTitle.toString(); latestTitleRef.current = v; setTitle(v) }
    yTitle.observe(seen)
    return () => yTitle.unobserve(seen)
  }, [yTitle])
  /** The editor shows this text (the server's, or a draft's), and nothing is saved for it. */
  const show = (next: { title: string; content: unknown[] }) => {
    applyingRef.current = true
    try { editor.replaceBlocks(editor.document, (next.content.length ? decorateBlocks(next.content) : [{ type: 'paragraph' }]) as never) } finally { applyingRef.current = false }
    originalBodyRef.current = next.content
    setTitle(next.title)
    latestTitleRef.current = next.title
    tellHeadings()
    tellPlaced()
  }
  const lastHeadingsRef = useRef('')
  const tellHeadings = () => {
    if (!onHeadings) return
    const list = headingsOf(editor.document)
    const key = JSON.stringify(list)
    if (key !== lastHeadingsRef.current) { lastHeadingsRef.current = key; onHeadings(list) }
  }
  const tellPlaced = () => {
    const ids = pageLinksOf(editor.document)
    setPlaced((old) => (ids.length === old.size && ids.every((id) => old.has(id)) ? old : new Set(ids)))
  }
  useEffect(() => { tellHeadings(); return () => onHeadings?.([]) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return { placed, latestTitleRef, savedTitleRef, applyingRef, originalBodyRef, read, typeTitle, show, tellHeadings, tellPlaced }
}
export type ShownText = ReturnType<typeof useShownText>
