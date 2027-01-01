// A page's document (BlockNote blocks) as plain text, and how much of it there is. Pure: the browser and the server both use it,
// to copy a text out when a save cannot be made, to compare two texts, and to refuse a save that would empty a page by mistake.
type Node = { type?: string; text?: string; content?: unknown; children?: unknown; props?: Record<string, unknown> }

/** A block that holds something other than letters: a photo, a file, a link to a page. */
const holdsSomething = (n: Node) => !!n.props && ['url', 'pageId'].some((k) => typeof n.props![k] === 'string' && n.props![k])

/** How much a document holds: its letters, and a fixed weight for each photo, file or page link. 0 is an empty page. */
export function pageWeight(blocks: unknown): number {
  let weight = 0
  const walk = (list: unknown) => {
    if (!Array.isArray(list)) return
    for (const n of list as Node[]) {
      if (!n || typeof n !== 'object') continue
      if (typeof n.text === 'string') weight += n.text.trim().length
      if (holdsSomething(n)) weight += 40
      if (n.type === 'mention' || n.type === 'citation' || n.type === 'tag') weight += 1
      // A program may give a paragraph's text as plain words.
      if (typeof n.content === 'string') weight += n.content.trim().length
      else walk(n.content)
      walk(n.children)
    }
  }
  walk(blocks)
  return weight
}

/** A document with at least this much in it is not emptied by a save that does not say so. */
export const GUARDED_WEIGHT = 40

const inline = (content: unknown): string => {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return (content as Node[]).map((n) => (typeof n.text === 'string' ? n.text : n.type === 'link' ? inline(n.content) : n.type === 'mention' ? `@${n.props?.label ?? ''}` : n.type === 'tag' ? `#${n.props?.name ?? ''}` : n.type === 'citation' ? `[${n.props?.label ?? ''}]` : n.type === 'unverified' ? '[?]' : '')).join('')
}

/** One line per block, nested blocks indented. For copying out and for comparing two versions. */
export function pageLines(blocks: unknown, depth = 0): string[] {
  if (!Array.isArray(blocks)) return []
  return (blocks as Node[]).flatMap((n) => {
    if (!n || typeof n !== 'object') return []
    const own = n.type === 'table' ? [] : [inline(n.content) || (holdsSomething(n) ? `[${n.type}]` : '')]
    return [...own.map((l) => '  '.repeat(depth) + l), ...pageLines(n.children, depth + 1)]
  })
}

export const pageText = (title: string, blocks: unknown) => [title, ...pageLines(blocks)].join('\n').replace(/\n{3,}/g, '\n\n').trim()

export type DiffLine = { kind: 'same' | 'mine' | 'theirs'; text: string }
/** A line diff of two texts (longest common subsequence). Mine: only in the first; theirs: only in the second. Texts are small, pages are not books. */
export function diffLines(mine: string[], theirs: string[]): DiffLine[] {
  const n = mine.length, m = theirs.length
  // Very long pages: skip the table and show both whole rather than stall the tab.
  if (n * m > 4_000_000) return [...mine.map((text) => ({ kind: 'mine' as const, text })), ...theirs.map((text) => ({ kind: 'theirs' as const, text }))]
  const t = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i][j] = mine[i] === theirs[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1])
  const out: DiffLine[] = []
  let i = 0, j = 0
  while (i < n && j < m) {
    if (mine[i] === theirs[j]) { out.push({ kind: 'same', text: mine[i] }); i++; j++ }
    else if (t[i + 1][j] >= t[i][j + 1]) out.push({ kind: 'mine', text: mine[i++] })
    else out.push({ kind: 'theirs', text: theirs[j++] })
  }
  while (i < n) out.push({ kind: 'mine', text: mine[i++] })
  while (j < m) out.push({ kind: 'theirs', text: theirs[j++] })
  return out
}
