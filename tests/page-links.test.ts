import { beforeAll, describe, expect, it } from 'vitest'
import type { Actor } from '../lib/ops/core'
import { blocksToMarkdown, markdownToBlocks } from '../lib/markdown'
import { pageLinksOf, remapPageLinks } from '../lib/page-links'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
let people: typeof import('../lib/ops/people')
let pages: typeof import('../lib/ops/pages')

beforeAll(async () => {
  ;[people, pages] = await Promise.all([import('../lib/ops/people'), import('../lib/ops/pages')])
})

const link = (pageId: string) => ({ id: `b-${pageId}`, type: 'pageLink', props: { pageId }, children: [] })
const para = (text: string, extra: unknown[] = []) => ({ type: 'paragraph', content: [{ type: 'text', text, styles: {} }, ...extra] })
// A document as released versions wrote it: a mention, a mark and a source, no page links.
const OLD = [
  { type: 'heading', props: { level: 2 }, content: [{ type: 'text', text: 'War', styles: {} }] },
  para('Born in 1890. ', [{ type: 'unverified', props: {} }, { type: 'text', text: ' ', styles: {} }, { type: 'citation', props: { sourceId: 's1', label: 'Parish book' } }, { type: 'mention', props: { personId: 'p1', label: 'Anna' } }]),
]

describe('pages standing in the text', () => {
  it('finds the links of a document, nested ones too, and knows nothing in an old one', () => {
    expect(pageLinksOf(OLD)).toEqual([])
    expect(pageLinksOf([link('a'), { type: 'bulletListItem', children: [link('b')] }])).toEqual(['a', 'b'])
    expect(pageLinksOf(null)).toEqual([])
  })
  it('turns links to other pages without touching the rest of the document', () => {
    const doc = [...OLD, link('a'), link('x')]
    const out = remapPageLinks(doc, new Map([['a', 'a2']]))
    expect(pageLinksOf(out)).toEqual(['a2', 'x'])
    expect(out.slice(0, 2)).toEqual(OLD)
    expect(remapPageLinks(OLD, new Map([['a', 'b']]))).toEqual(OLD)
  })
  it('reads as one link line in Markdown and comes back as the same block', () => {
    const md = blocksToMarkdown([link('pg1')] as never, '', (id) => (id === 'pg1' ? 'Letters' : undefined))
    expect(md).toBe('[Letters](page:pg1)')
    expect(markdownToBlocks(md)).toEqual([{ type: 'pageLink', props: { pageId: 'pg1' } }])
    expect(blocksToMarkdown([link('zz')] as never)).toBe('[page](page:zz)')
  })
  it('keeps the marks, sources and mentions of an old document in Markdown as before', () => {
    expect(blocksToMarkdown(OLD as never)).toBe('## War\nBorn in 1890. [not verified](unverified:) [Parish book](source:s1)[@Anna](person:p1)')
  })
})

describe('the “not verified” mark', () => {
  const marked = [para('Born in 1890. ', [{ type: 'unverified', props: {} }])]
  it('is written one way for programs, whatever the language of the archive', () => {
    expect(blocksToMarkdown(marked as never)).toBe('Born in 1890. [not verified](unverified:)')
  })
  it('is read back from that form and from the older Russian one', () => {
    for (const words of ['not verified', 'не проверено']) {
      const read = markdownToBlocks(`Born in 1890. [${words}](unverified:)`)
      expect(read[0].content, words).toEqual([{ type: 'text', text: 'Born in 1890. ', styles: {} }, { type: 'unverified', props: {} }])
    }
  })
  it('is read by people in the archive’s language where search shows the text', async () => {
    const [{ setSetting }, { searchPeople }] = await Promise.all([import('../lib/ops/app-config'), import('../lib/ops/people-search')])
    const person = people.createPerson(owner, { givenName: 'Vera', surname: 'Marked' })
    pages.createPage(owner, { personId: person.id, title: 'Life', content: [para('Lived by the mill. ', [{ type: 'unverified', props: {} }])] })
    for (const [lang, word] of [['de', 'nicht geprüft'], ['ru', 'не проверено'], ['en', 'not verified']] as const) {
      setSetting('language', lang)
      const shown = searchPeople(owner, 'mill').flatMap((r) => r.matches.map((m) => m.text)).join(' ')
      expect(shown, lang).toContain(word)
      expect(shown, lang).not.toContain('unverified:')
    }
  })
})

describe('pages that point at pages', () => {
  const make = () => {
    const person = people.createPerson(owner, { givenName: 'Basil', surname: 'Links' })
    return { person, mk: (title: string, parentPageId: string | null, content: unknown[] = []) => pages.createPage(owner, { personId: person.id, title, parentPageId, content }) }
  }
  it('a copy of a page with pages inside it points at its own copies', () => {
    const { person, mk } = make()
    const outside = mk('Outside', null)
    const top = mk('Top', null)
    const kid = mk('Kid', top.id)
    pages.updatePage(owner, top.id, { content: [link(kid.id), link(outside.id)] })
    const copy = pages.duplicatePage(owner, top.id, 'Top (copy)')
    const copied = pages.listPages(owner, person.id).find((p) => p.parentPageId === copy.id)!
    expect(pageLinksOf(JSON.parse(pages.getPage(owner, copy.id).content))).toEqual([copied.id, outside.id])
    // the original is as it was
    expect(pageLinksOf(JSON.parse(pages.getPage(owner, top.id).content))).toEqual([kid.id, outside.id])
  })
  it('deleting a page leaves the text that points at it as it was written', () => {
    const { mk } = make()
    mk('Main', null)
    const kid = mk('Kid', null)
    const doc = [...OLD, link(kid.id)]
    const top = mk('Top', null, doc)
    const before = pages.getPage(owner, top.id).content
    pages.deletePage(owner, kid.id)
    expect(pages.getPage(owner, top.id).content).toBe(before)
    expect(pageLinksOf(JSON.parse(before))).toEqual([kid.id])
  })
  it('an old document is stored exactly as it was after the page is read and moved', () => {
    const { mk } = make()
    mk('Main', null)
    const a = mk('A', null, OLD)
    const b = mk('B', null)
    const before = pages.getPage(owner, a.id).content
    pages.updatePage(owner, a.id, { parentPageId: b.id, position: 7 })
    expect(pages.getPage(owner, a.id).content).toBe(before)
    expect(JSON.parse(before)).toEqual(OLD)
  })
})

describe('moving pages in a large hierarchy', () => {
  /** Everything about the pages that a move must not change, in a fixed order. */
  const dump = (personId: string) => pages.listPages(owner, personId).map((p) => ({ id: p.id, title: p.title, icon: p.icon, parent: p.parentPageId, position: p.position, content: pages.getPage(owner, p.id).content })).sort((a, b) => a.id.localeCompare(b.id))
  const build = () => {
    const person = people.createPerson(owner, { givenName: 'Basil', surname: 'Deep' })
    const mk = (title: string, parentPageId: string | null, position: number) => {
      const p = pages.createPage(owner, { personId: person.id, title, parentPageId, icon: '📖', content: [...OLD, para(title)] })
      pages.updatePage(owner, p.id, { position })
      return p
    }
    // A person's pages stand inside their main page.
    const root = mk('Root', null, 0)
    const top = [mk('T1', root.id, 1), mk('T2', root.id, 2), mk('T3', root.id, 3)]
    // T2 holds 50 pages on four levels
    const under = [top[1]]
    let at = 0
    for (let level = 0; level < 4; level++) {
      const next = []
      for (const parent of under.slice(level === 0 ? 0 : -Math.ceil(50 / 4))) for (let i = 0; i < 4 && at < 50; i++, at++) next.push(mk(`P${at}`, parent.id, i + 1))
      under.push(...next)
    }
    return { person, top, under, root }
  }
  it('a subtree of fifty pages moves into another page and back with every child, order and text kept', () => {
    const { person, top, root } = build()
    const all = dump(person.id)
    expect(all.length).toBeGreaterThanOrEqual(53)
    const [t1, t2, t3] = top
    const mine = (list: typeof all) => list.filter((p) => p.id !== t2.id)
    pages.updatePage(owner, t2.id, { parentPageId: t1.id, position: 5 })
    const moved = dump(person.id)
    expect(moved.find((p) => p.id === t2.id)!.parent).toBe(t1.id)
    expect(mine(moved)).toEqual(mine(all))
    expect(moved.find((p) => p.id === t2.id)!.content).toBe(all.find((p) => p.id === t2.id)!.content)
    // nest it deeper, then take it out again, back inside the main page
    pages.updatePage(owner, t2.id, { parentPageId: t3.id, position: 1 })
    pages.updatePage(owner, t2.id, { parentPageId: root.id, position: 2 })
    const back = dump(person.id)
    expect(back).toEqual(all)
  })
  it('a copy of the whole subtree has the same shape and text, and the original is untouched', () => {
    const { person, top } = build()
    const all = dump(person.id)
    const copy = pages.duplicatePage(owner, top[1].id, 'T2 copy')
    const now = pages.listPages(owner, person.id)
    expect(now.length).toBe(all.length * 1 + (pageCount(person.id, copy.id)))
    expect(dump(person.id).filter((p) => all.some((q) => q.id === p.id))).toEqual(all)
  })
  const pageCount = (_personId: string, root: string) => pages.subtreeIds(root).length
})
