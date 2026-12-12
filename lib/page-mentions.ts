// The pages the editor's "@" popup offers after the people: this person's pages whose title (or the path above them)
// holds what was typed, in the order of the page tree, the page being written left out. At most `max` are shown; `more` says how
// many others fit, so the popup can ask to keep typing. Choosing one stores the same page link as "Link to page".
import { ancestors, flatten } from './page-tree'
import type { PageMeta } from './types'

export interface PageMatch { page: PageMeta; path: string }

const norm = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase()

export function matchPages(pages: PageMeta[], current: string, query: string, untitled: string, max = 5): { shown: PageMatch[]; more: number } {
  const q = norm(query.trim())
  const all: PageMatch[] = []
  for (const r of flatten(pages)) {
    if (r.page.id === current) continue
    const path = ancestors(pages, r.page.id).map((a) => a.title || untitled).join(' › ')
    if (q && !norm(`${r.page.title || untitled} ${path}`).includes(q)) continue
    all.push({ page: r.page, path })
  }
  return { shown: all.slice(0, max), more: Math.max(0, all.length - max) }
}
