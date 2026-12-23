// A page's JSON through its shared editing state (Yjs) and back, over every page the released versions' fixtures hold.
import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { applyJson, docFromJson, jsonFromDoc, normalize, titleOf } from '@/lib/sync-server/page-doc'
import { allFixtures } from './archive-fixtures'

/** Every word, mark and link a document carries, in order: what must survive whatever else BlockNote fills in. */
function words(node: unknown, out: string[] = []): string[] {
  if (Array.isArray(node)) node.forEach((n) => words(n, out))
  else if (node && typeof node === 'object') {
    const o = node as Record<string, unknown>
    // Neighbouring runs of text are one run to BlockNote: they are compared as one.
    if (o.type === 'text' && typeof o.text === 'string') {
      if (out.at(-1)?.startsWith('T:')) out[out.length - 1] += o.text
      else out.push(`T:${o.text}`)
      return out
    }
    if (typeof o.type === 'string') out.push(`<${o.type}>`)
    if (typeof o.text === 'string') out.push(o.text)
    if (typeof o.href === 'string') out.push(o.href)
    if (o.props && typeof o.props === 'object') for (const [k, v] of Object.entries(o.props as object)) if (['personId', 'label', 'sourceId', 'name', 'pageId', 'url', 'caption'].includes(k) && v !== '') out.push(`${k}=${v}`)
    if (o.styles && typeof o.styles === 'object') out.push(JSON.stringify(o.styles))
    words(o.content, out)
    words(o.children, out)
  }
  return out
}

const fixtures = allFixtures()
const pagesOf = (db: Buffer) => {
  const sqlite = new Database(db)
  try { return sqlite.prepare('select id, title, content from pages').all() as { id: string; title: string; content: string }[] } finally { sqlite.close() }
}

describe('a page through its shared editing state', () => {
  it('has fixtures of the released versions to check', () => {
    expect(fixtures.length).toBeGreaterThanOrEqual(10)
  })

  for (const f of fixtures) {
    it(`${f.tag} ${f.size}: every page comes back as the editor itself would save it, with every word, mark and link`, () => {
      let checked = 0
      for (const page of pagesOf(f.db)) {
        const blocks = JSON.parse(page.content) as unknown[]
        const doc = docFromJson(blocks, page.title)
        const back = jsonFromDoc(doc)
        expect(titleOf(doc)).toBe(page.title)
        // Golden: the same as BlockNote's own reading of the page, which is what any save already stored.
        expect(back).toEqual(normalize(blocks))
        // Nothing a person wrote goes missing or changes on the way.
        expect(words(back).filter((w) => !w.startsWith('{'))).toEqual(words(blocks).filter((w) => !w.startsWith('{')))
        // Through twice is through once.
        expect(jsonFromDoc(docFromJson(back, page.title))).toEqual(back)
        checked++
      }
      expect(checked).toBeGreaterThan(0)
    })
  }

  it('writing another version into a shared state leaves it holding exactly that version', () => {
    const pages = fixtures.flatMap((f) => pagesOf(f.db)).slice(0, 60)
    for (let i = 1; i < pages.length; i++) {
      const doc = docFromJson(JSON.parse(pages[i - 1].content), pages[i - 1].title)
      const next = JSON.parse(pages[i].content) as unknown[]
      applyJson(doc, next, pages[i].title, 'test')
      // An empty page is held as one empty paragraph, which the editor shows for it anyway.
      const noIds = (b: unknown[]) => JSON.parse(JSON.stringify(b, (k, v) => (k === 'id' ? undefined : v)))
      expect(next.length ? jsonFromDoc(doc) : noIds(jsonFromDoc(doc))).toEqual(next.length ? normalize(next) : noIds(normalize([{ type: 'paragraph' }])))
      expect(titleOf(doc)).toBe(pages[i].title)
    }
  })
})
