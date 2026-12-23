/**
 * The custom parts of a page's document, declared once: the editor (components/page-editor.tsx, components/page-link-block.tsx)
 * draws them, and the server (lib/sync-server/page-doc.ts) builds the same schema to turn a page's JSON into its shared editing
 * state and back. A difference between the two would change a page on its way through, so both read these.
 */
export const INLINE_CONFIGS = {
  mention: { type: 'mention', propSchema: { personId: { default: '' }, label: { default: '' } }, content: 'none' },
  /** A mark on a paragraph: nobody has checked this yet. */
  unverified: { type: 'unverified', propSchema: {}, content: 'none' },
  /** A link from a paragraph to one of this person's sources. */
  citation: { type: 'citation', propSchema: { sourceId: { default: '' }, label: { default: '' } }, content: 'none' },
  /** A #tag in the text. */
  tag: { type: 'tag', propSchema: { name: { default: '' } }, content: 'none' },
} as const

/** A block that holds only another page's id. */
export const PAGE_LINK_CONFIG = { type: 'pageLink', propSchema: { pageId: { default: '' } }, content: 'none' } as const

/** The name of the shared fragment that holds a page's blocks, and of the text that holds its title. */
export const DOC_FRAGMENT = 'blocks'
export const DOC_TITLE = 'title'
