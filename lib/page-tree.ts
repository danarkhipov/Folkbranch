// A person's pages as a tree: where a dragged page lands, the keyboard moves, and the headings of a page for its contents.
// Only the arithmetic lives here; the write is the existing move_page operation, so history and undo see it.
import { rootOf } from './page-root'
import type { PageMeta } from './types'

export type Zone = 'before' | 'inside' | 'after'
export type Move = 'up' | 'down' | 'indent' | 'outdent'
export interface Placement { parentPageId: string | null; position: number }

const known = new WeakMap<PageMeta[], { ids: Set<string>; root: string | null }>()
function facts(pages: PageMeta[]) {
  let f = known.get(pages)
  if (!f) known.set(pages, (f = { ids: new Set(pages.map((p) => p.id)), root: rootOf(pages)?.id ?? null }))
  return f
}

/** The person's main page: the one every other page lives in (see lib/page-root.ts). Null when there are no pages. */
export const rootPage = (pages: PageMeta[]): PageMeta | null => pages.find((p) => p.id === facts(pages).root) ?? null

/**
 * The page this one stands in. There is one root, so a page with no parent, or whose parent is not among this person's pages (an
 * older version allowed both, and made several such pages), stands inside the root, as the data now has it; only the root has no parent.
 */
export function parentOf(pages: PageMeta[], p: PageMeta): string | null {
  const f = facts(pages)
  if (p.parentPageId && f.ids.has(p.parentPageId)) return p.parentPageId
  return p.id === f.root ? null : f.root
}

export const childrenOf = (pages: PageMeta[], parent: string | null) =>
  pages.filter((p) => parentOf(pages, p) === parent).sort((a, b) => a.position - b.position)

/** The pages above this one, the top level first. */
export function ancestors(pages: PageMeta[], id: string): PageMeta[] {
  const out: PageMeta[] = []
  let cur = pages.find((p) => p.id === id)
  while (cur) {
    const parent = parentOf(pages, cur)
    cur = parent ? pages.find((p) => p.id === parent) : undefined
    if (cur) {
      if (out.includes(cur)) break
      out.unshift(cur)
    }
  }
  return out
}

/** `id` is `ancestor` itself or somewhere under it. */
export const isWithin = (pages: PageMeta[], ancestor: string, id: string) => id === ancestor || ancestors(pages, id).some((p) => p.id === ancestor)

export interface Row { page: PageMeta; depth: number; children: number }
/** The tree as rows from top to bottom; the children of a collapsed page are left out. */
export function flatten(pages: PageMeta[], collapsed: ReadonlySet<string> = new Set()): Row[] {
  const out: Row[] = []
  const walk = (parent: string | null, depth: number) => {
    for (const page of childrenOf(pages, parent)) {
      const kids = childrenOf(pages, page.id).length
      out.push({ page, depth, children: kids })
      if (kids && !collapsed.has(page.id)) walk(page.id, depth + 1)
    }
  }
  walk(null, 0)
  return out
}

/** Where `dragId` goes when dropped before, after or inside `target`; null when it would stay where it is or go inside itself. */
export function placement(pages: PageMeta[], dragId: string, target: PageMeta, zone: Zone): Placement | null {
  if (pages.some((p) => p.id === dragId) && isWithin(pages, dragId, target.id)) return null
  // The root stands alone at the top: nothing is dropped beside it, and it is dropped nowhere.
  if (dragId === rootPage(pages)?.id || (zone !== 'inside' && parentOf(pages, target) === null)) return null
  if (zone === 'inside') {
    const kids = childrenOf(pages, target.id).filter((p) => p.id !== dragId)
    const last = kids.at(-1)
    const drag = pages.find((p) => p.id === dragId)
    if (drag && parentOf(pages, drag) === target.id && childrenOf(pages, target.id).at(-1)?.id === dragId) return null
    return { parentPageId: target.id, position: last ? last.position + 1 : target.position }
  }
  const parent = parentOf(pages, target)
  const all = childrenOf(pages, parent)
  const at = all.findIndex((p) => p.id === dragId)
  if (at >= 0 && all[zone === 'before' ? at + 1 : at - 1]?.id === target.id) return null
  const siblings = all.filter((p) => p.id !== dragId)
  const i = siblings.findIndex((p) => p.id === target.id)
  const prev = zone === 'before' ? siblings[i - 1] : target
  const next = zone === 'before' ? target : siblings[i + 1]
  const position = prev && next ? (prev.position + next.position) / 2 : prev ? prev.position + 1 : next.position - 1
  return { parentPageId: parent, position }
}

/** A move from the keyboard or the page menu, Notion's way: up, down, into the page above, out to the parent's level. */
export function shift(pages: PageMeta[], id: string, move: Move): Placement | null {
  const page = pages.find((p) => p.id === id)
  if (!page) return null
  const parent = parentOf(pages, page)
  const siblings = childrenOf(pages, parent)
  const i = siblings.findIndex((p) => p.id === id)
  if (move === 'up') return siblings[i - 1] ? placement(pages, id, siblings[i - 1], 'before') : null
  if (move === 'down') return siblings[i + 1] ? placement(pages, id, siblings[i + 1], 'after') : null
  if (move === 'indent') return siblings[i - 1] ? placement(pages, id, siblings[i - 1], 'inside') : null
  const up = parent ? pages.find((p) => p.id === parent) : undefined
  return up ? placement(pages, id, up, 'after') : null
}

/** A finger drags a page only after resting on it this long, so a swipe still scrolls the list. */
export const LONG_PRESS_MS = 400
/** How far a resting finger may drift before it counts as a swipe. */
export const LONG_PRESS_SLOP = 8

/** What a touch that began `elapsed` ms ago and has moved (dx, dy) since means: still waiting, a drag begins, or it is a swipe. */
export function longPress(elapsed: number, dx: number, dy: number): 'wait' | 'drag' | 'cancel' {
  if (Math.hypot(dx, dy) > LONG_PRESS_SLOP) return 'cancel'
  return elapsed >= LONG_PRESS_MS ? 'drag' : 'wait'
}

/** How far to scroll this frame while a page is held at height `y` of a list spanning `top`…`bottom`: faster the nearer the edge, 0 away from it. */
export function edgeScroll(y: number, top: number, bottom: number, zone = 28, max = 14): number {
  if (y < top + zone) return -Math.ceil(max * Math.min(1, (top + zone - y) / zone))
  if (y > bottom - zone) return Math.ceil(max * Math.min(1, (y - (bottom - zone)) / zone))
  return 0
}

export interface Heading { id: string; level: 1 | 2 | 3; text: string }
type Inline = { type?: string; text?: string; content?: unknown; props?: { label?: string; name?: string } }

const inlineText = (content: unknown): string =>
  Array.isArray(content)
    ? content.map((c: Inline) => (c.type === 'text' ? c.text ?? '' : c.type === 'link' ? inlineText(c.content) : c.type === 'mention' ? c.props?.label ?? '' : c.type === 'tag' ? c.props?.name ?? '' : '')).join('')
    : ''

/** The page's headings of the first three levels, in reading order, nested blocks included; empty ones are left out. */
export function headingsOf(blocks: unknown): Heading[] {
  const out: Heading[] = []
  const walk = (list: unknown) => {
    if (!Array.isArray(list)) return
    for (const b of list as { id?: string; type?: string; props?: { level?: number }; content?: unknown; children?: unknown }[]) {
      const level = Number(b.props?.level ?? 1)
      const text = b.type === 'heading' ? inlineText(b.content).trim() : ''
      if (text && b.id && level >= 1 && level <= 3) out.push({ id: b.id, level: level as 1 | 2 | 3, text })
      walk(b.children)
    }
  }
  walk(blocks)
  return out
}
