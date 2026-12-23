/**
 * A page's JSON and its shared editing state (Yjs), both ways, with the editor's own schema (lib/page-schema.ts) and BlockNote's
 * own converters, run without a screen. Loaded only when a page is edited together.
 */
import * as Y from 'yjs'
import { BlockNoteEditor, BlockNoteSchema, createBlockSpec, createInlineContentSpec, defaultBlockSpecs, defaultInlineContentSpecs } from '@blocknote/core'
import { _blocksToProsemirrorNode, blocksToYXmlFragment, yXmlFragmentToBlocks } from '@blocknote/core/yjs'
import { updateYFragment } from 'y-prosemirror'
import { DOC_FRAGMENT, DOC_TITLE, INLINE_CONFIGS, PAGE_LINK_CONFIG } from '@/lib/page-schema'

// Drawing is the browser's business: on the server a spec only needs its config, which decides the document's shape.
const nothing = () => ({ dom: undefined as never })
const inline = Object.fromEntries(Object.entries(INLINE_CONFIGS).map(([k, c]) => [k, createInlineContentSpec(c as never, { render: nothing } as never)]))
const schema = BlockNoteSchema.create({
  inlineContentSpecs: { ...defaultInlineContentSpecs, ...inline } as never,
  blockSpecs: { ...defaultBlockSpecs, pageLink: createBlockSpec(PAGE_LINK_CONFIG, { render: nothing } as never)() } as never,
})

let editor: BlockNoteEditor<never, never, never> | null = null
const headless = () => (editor ??= BlockNoteEditor.create({ schema, _headless: true } as never) as never)

export type Blocks = unknown[]

/** A new shared state holding these blocks and this title. */
export function docFromJson(blocks: Blocks, title: string): Y.Doc {
  const doc = new Y.Doc({ gc: true })
  doc.transact(() => {
    if (blocks.length) blocksToYXmlFragment(headless(), blocks as never, doc.getXmlFragment(DOC_FRAGMENT))
    doc.getText(DOC_TITLE).insert(0, title)
  })
  return doc
}

/** The blocks a shared state holds, as the editor would save them. */
export function jsonFromDoc(doc: Y.Doc): Blocks {
  const fragment = doc.getXmlFragment(DOC_FRAGMENT)
  if (!fragment.length) return []
  return yXmlFragmentToBlocks(headless(), fragment) as Blocks
}

export const titleOf = (doc: Y.Doc) => doc.getText(DOC_TITLE).toString()

/** What the editor makes of a stored page: the same blocks with every default filled in. A page read and saved unchanged is this. */
export function normalize(blocks: Blocks): Blocks {
  return jsonFromDoc(docFromJson(blocks, ''))
}

/**
 * Makes the shared state hold `blocks` and `title` (written another way: an undo, an agent, an older page) with the smallest
 * change, so what is typed into it at the same moment elsewhere still merges.
 */
export function applyJson(doc: Y.Doc, blocks: Blocks, title: string, origin: unknown) {
  doc.transact(() => {
    const fragment = doc.getXmlFragment(DOC_FRAGMENT)
    const node = _blocksToProsemirrorNode(headless(), (blocks.length ? blocks : [{ type: 'paragraph' }]) as never)
    updateYFragment(doc, fragment, node, { mapping: new Map(), isOMark: new Map() })
    const text = doc.getText(DOC_TITLE)
    const was = text.toString()
    if (was !== title) {
      // The common start and end stay; only the middle is replaced.
      let a = 0
      while (a < was.length && a < title.length && was[a] === title[a]) a++
      let b = 0
      while (b < was.length - a && b < title.length - a && was[was.length - 1 - b] === title[title.length - 1 - b]) b++
      text.delete(a, was.length - a - b)
      text.insert(a, title.slice(a, title.length - b))
    }
  }, origin)
}
