/**
 * Where the first line of a block sits, so the editor's side buttons (the plus and the drag handle) are centred on it
 * whatever the block is. BlockNote ships a fixed offset per heading level made for its own font sizes; this app scales the
 * type, so the offset is measured from the block itself: the top of its text, its padding and the line height it really has.
 */
export function firstLineCenter(block: Element): number | null {
  const content = block.querySelector<HTMLElement>('.bn-block-content')
  if (!content) return null
  // The first thing holding text (a table's first cell, a heading, a list item's line), else the block's own box (a picture, a file).
  const text = content.querySelector<HTMLElement>('.bn-inline-content')
  const target = text ?? content
  const rect = target.getBoundingClientRect()
  const style = getComputedStyle(target)
  const size = parseFloat(style.fontSize) || 16
  const lineHeight = style.lineHeight === 'normal' ? size * 1.2 : parseFloat(style.lineHeight) || size * 1.2
  if (text) return rect.top + (parseFloat(style.borderTopWidth) || 0) + (parseFloat(style.paddingTop) || 0) + lineHeight / 2
  // A block that is not text: the middle of a short one, the top band (two lines) of a tall one.
  const pad = parseFloat(style.paddingTop) || 0
  return rect.top + pad + Math.min(rect.height - pad * 2, lineHeight * 2) / 2
}

/** A Floating UI middleware for the side menu: moves it so its middle is on the block's first line. */
export const alignToFirstLine = {
  name: 'alignToFirstLine',
  fn: ({ rects, elements }: { rects: { reference: { y: number }; floating: { height: number } }; elements: { reference: { getBoundingClientRect: () => DOMRect; contextElement?: Element } } }) => {
    // The reference is the block, or a stand-in for it that names the block in `contextElement`.
    const ref = elements.reference
    const block = ref.contextElement ?? (ref as unknown as Element)
    const center = typeof block.querySelector === 'function' ? firstLineCenter(block) : null
    if (center === null) return {}
    return { y: center - ref.getBoundingClientRect().top + rects.reference.y - rects.floating.height / 2 }
  },
}
