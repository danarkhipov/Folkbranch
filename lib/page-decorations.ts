// Formatting in a shared page belongs to the view. Writing marks into Yjs on open
// would change the archive, and shortening a URL there would change its text.
import { createExtension } from '@blocknote/core'
import type { Node } from '@tiptap/pm/model'
import { Plugin } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { splitText, type TextPart } from './linkify'

function references(doc: Node, cache: WeakMap<Node, TextPart[]>) {
  const all: Decoration[] = []
  doc.descendants((node, pos) => {
    if (!node.isText || !node.text || node.marks.some((m) => m.type.name === 'link' || m.type.name === 'code')) return
    let parts = cache.get(node)
    if (!parts) {
      parts = splitText(node.text, true)
      cache.set(node, parts)
    }
    let from = pos
    for (const part of parts) {
      const to = from + (part.href ?? part.text).length
      if (part.href) all.push(Decoration.inline(from, to, { nodeName: 'a', href: part.href, class: 'page-url', title: part.href, 'aria-label': part.text }))
      else if (part.reference) all.push(Decoration.inline(from, to, { nodeName: 'code' }))
      from = to
    }
  })
  return DecorationSet.create(doc, all)
}

export const pageReferences = createExtension(() => {
  // ProseMirror shares unchanged text nodes. Cursor moves do no work and an edit
  // only parses the new text, even in a long biography.
  const cache = new WeakMap<Node, TextPart[]>()
  const plugin = new Plugin<DecorationSet>({
    state: {
      init: (_, state) => references(state.doc, cache),
      apply: (tr, previous) => tr.docChanged ? references(tr.doc, cache) : previous,
    },
    props: { decorations(state) { return this.getState(state) } },
  })
  return { key: 'pageReferences', prosemirrorPlugins: [plugin] }
})
