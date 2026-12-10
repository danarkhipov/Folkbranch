// A page can stand in another page's text as a block that points at it ('pageLink', props.pageId). The page is not in the
// block: taking the block out of the text leaves the page where it is, and a page that is gone leaves a block that says so.
type Block = { type?: string; props?: { pageId?: string }; children?: unknown }

/** The pages a document points at, in reading order, children of blocks included. */
export function pageLinksOf(blocks: unknown): string[] {
  const out: string[] = []
  const walk = (list: unknown) => {
    if (!Array.isArray(list)) return
    for (const b of list as Block[]) {
      if (b?.type === 'pageLink' && b.props?.pageId) out.push(b.props.pageId)
      walk(b?.children)
    }
  }
  walk(blocks)
  return out
}

/** The same document with its page links turned to other pages (a copy of a page and the pages inside it keeps its own links). */
export function remapPageLinks<T>(blocks: T, to: ReadonlyMap<string, string>): T {
  const walk = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(walk)
    if (node && typeof node === 'object') {
      const o = node as Record<string, unknown> & Block
      const swapped = o.type === 'pageLink' && o.props?.pageId && to.has(o.props.pageId) ? { ...o, props: { ...o.props, pageId: to.get(o.props.pageId)! } } : o
      return Object.fromEntries(Object.entries(swapped).map(([k, v]) => [k, k === 'children' ? walk(v) : v]))
    }
    return node
  }
  return walk(blocks) as T
}
