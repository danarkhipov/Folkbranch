/**
 * A page's copy kept aside on this device (lib/sync/doc-provider.ts) as the recovery list shows it, and as a new page's text:
 * its words, one paragraph per line, so a person can put it back as a page of its own. Marks and mentions are not carried;
 * the full state stays in the entry and in "Export as a file".
 */
import * as Y from 'yjs'
import { yXmlFragmentToProsemirrorJSON } from 'y-prosemirror'
import { DOC_FRAGMENT, DOC_TITLE } from '../page-schema'

/** The words of a document's text, for a person reading a copy kept aside. */
export function plainText(node: unknown, out: string[] = []): string[] {
  const n = node as { text?: string; content?: unknown; children?: unknown[]; type?: string }
  if (typeof n?.text === 'string') out.push(n.text)
  if (Array.isArray(n?.content)) n.content.forEach((c) => plainText(c, out))
  // A block of a draft, as BlockNote keeps it: the blocks under it are on lines of their own.
  if (n?.children) { out.push('\n'); n.children.forEach((c) => plainText(c, out)) }
  if (n?.type === 'blockContainer') out.push('\n')
  return out
}

const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s) }

/**
 * What a browser keeps aside when the server made a page's shared state anew (a restore, a replacing import, a rebuilt cache) and
 * its own copy cannot be merged, or no longer has the page (`serverUpdate` is null): its text, title and full state. Nothing
 * (null) when the copy holds nothing the server does not, so a rebuilt cache with the same words leaves no entry; anything not
 * yet sent (`unsent`) is always kept.
 */
export function keptCopy(doc: Y.Doc, serverUpdate: Uint8Array | null, pageId: string, unsent: boolean) {
  const fragment = doc.getXmlFragment(DOC_FRAGMENT)
  const prosemirror = yXmlFragmentToProsemirrorJSON(fragment)
  const title = doc.getText(DOC_TITLE).toString()
  if (!fragment.length && !title) return null
  const text = plainText(prosemirror).join('').trim()
  let differs = unsent || !serverUpdate
  if (!differs && serverUpdate) {
    const theirs = new Y.Doc()
    try {
      Y.applyUpdate(theirs, serverUpdate)
      differs = title !== theirs.getText(DOC_TITLE).toString() || text !== plainText(yXmlFragmentToProsemirrorJSON(theirs.getXmlFragment(DOC_FRAGMENT))).join('').trim()
    } catch { differs = true } finally { theirs.destroy() }
  }
  if (!differs) return null
  return { pageId, title, text, prosemirror, state: b64(Y.encodeStateAsUpdate(doc)) }
}

export interface KeptPage {
  pageId: string
  title: string
  /** The person whose page it was, when the page still existed. */
  personId: string | null
  /** The first words, for the list. */
  preview: string
  /** The page's own blocks when the copy has them (a draft); otherwise paragraphs, one per line of the text. */
  blocks: { type: string; content: { type: 'text'; text: string; styles: Record<string, never> }[] }[]
  newTitle: (suffix: string) => string
}

export function pageFromKept(value: unknown): KeptPage | null {
  const v = value as { pageId?: unknown; title?: unknown; text?: unknown; content?: unknown; personId?: unknown } | null
  if (!v || typeof v !== 'object' || typeof v.pageId !== 'string') return null
  const text = typeof v.text === 'string' ? v.text : ''
  const title = typeof v.title === 'string' ? v.title : ''
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean)
  return {
    pageId: v.pageId,
    title,
    personId: typeof v.personId === 'string' && v.personId ? v.personId : null,
    preview: text.replace(/\s+/g, ' ').slice(0, 120),
    blocks: Array.isArray(v.content) ? v.content as KeptPage['blocks'] : lines.map((line) => ({ type: 'paragraph', content: [{ type: 'text', text: line, styles: {} }] })),
    newTitle: (suffix) => `${title || '…'} (${suffix})`.slice(0, 200),
  }
}
