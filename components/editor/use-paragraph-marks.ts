'use client'
// What the app's own marks write: a paragraph marked unverified or given a source, a #tag (which also joins the
// person's groups), and the sources of this person.
import { useMemo, useState } from 'react'
import type { QueryClient } from '@tanstack/react-query'
import { useFormCopy, savePersonFields } from '@/lib/client'
import { qk } from '@/lib/query-keys'
import { compareNames, type Graph } from '@/lib/types'
import { newId } from '@/lib/util/id'
import type { schema } from './schema'

export interface MarksInput { editor: typeof schema.BlockNoteEditor; graph: Graph; personId: string; qc: QueryClient; notify: (text: string) => void; t: (phrase: string) => string }

export function useParagraphMarks({ editor, graph, personId, qc, notify, t }: MarksInput) {
  const people = useMemo(() => graph.persons.filter((p) => !p.hidden).sort(compareNames), [graph])
  const person = graph.persons.find((p) => p.id === personId)
  const sources = person?.sources ?? []
  /** The paragraph a source is being chosen for, and whether it already has one. */
  const [sourceFor, setSourceFor] = useState<{ id: string; edit: boolean } | null>(null)
  const [newSource, setNewSource] = useState('')
  useFormCopy(t('New source'), newSource)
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
    savePersonFields(person, { tags: [...person.tags, name] }).then(() => qc.invalidateQueries({ queryKey: qk.graph })).catch(() => notify(t('Could not save')))
  }
  const [creating, setCreating] = useState(false)
  const createSource = async () => {
    const name = newSource.trim()
    if (creating || !name || !person || !sourceFor) return
    const id = newId()
    setCreating(true)
    try {
      await savePersonFields(person, { sources: [...sources, { id, title: name, ref: '', page: '', url: '', reliability: 'copy' }] })
    } catch { notify(t('Could not save')); return } finally { setCreating(false) }
    qc.invalidateQueries({ queryKey: qk.graph })
    setNewSource('')
    cite(sourceFor.id, id, name)
  }
  return { people, person, sources, sourceFor, setSourceFor, newSource, setNewSource, marks, cite, addTag, createSource, creating }
}
