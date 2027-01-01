import { beforeAll, describe, expect, it } from 'vitest'
import type { Actor } from '../lib/ops/core'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const reader: Actor = { userId: 'r', name: 'Reader', role: 'reader', personId: null }

let people: typeof import('../lib/ops/people')
let pages: typeof import('../lib/ops/pages')
let settings: typeof import('../lib/ops/settings')
let core: typeof import('../lib/ops/core')

beforeAll(async () => {
  ;[people, pages, settings, core] = await Promise.all([import('../lib/ops/people'), import('../lib/ops/pages'), import('../lib/ops/settings'), import('../lib/ops/core')])
})

const text = [{ type: 'paragraph', content: [{ type: 'text', text: 'Letters from the front' }] }]
const tree = (personId: string) => {
  const list = pages.listPages(owner, personId)
  const walk = (parent: string | null, depth: number): string[] => list.filter((p) => p.parentPageId === parent).flatMap((p) => [`${'-'.repeat(depth)}${p.title}`, ...walk(p.id, depth + 1)])
  return walk(null, 0)
}

function family() {
  const person = people.createPerson(owner, { givenName: 'Basil', surname: 'Copy' })
  const mk = (title: string, parentPageId: string | null, _position: number, content: unknown[] = []) => pages.createPage(owner, { personId: person.id, title, parentPageId, icon: 'lucide:book-open', content })
  const bio = mk('Bio', null, 1, text)
  const ports = mk('Ports', bio.id, 1)
  const war = mk('War', bio.id, 2, text)
  const letters = mk('Letters', war.id, 1, text)
  const photos = mk('Photos', null, 3)
  for (const [p, position] of [[bio, 1], [ports, 1], [war, 2], [letters, 1], [photos, 3]] as const) pages.updatePage(owner, p.id, { position })
  return { person, bio, ports, war, letters, photos }
}

describe('duplicating a page', () => {
  it('copies the page with every page under it, and names only the top one', () => {
    const { person, bio } = family()
    const copy = pages.duplicatePage(owner, bio.id, 'Bio (copy)')
    // Bio is the person's main page, so its copy, with everything inside it, goes inside it, last.
    expect(tree(person.id)).toEqual(['Bio', '-Ports', '-War', '--Letters', '-Photos', '-Bio (copy)', '--Ports', '--War', '---Letters', '--Photos'])
    expect(copy.title).toBe('Bio (copy)')
    expect(copy.parentPageId).toBe(bio.id)
    expect(copy.icon).toBe('lucide:book-open')
    const below = pages.listPages(owner, person.id).filter((p) => p.parentPageId === copy.id)
    expect(below.map((p) => p.title)).toEqual(['Ports', 'War', 'Photos'])
    expect(below.every((p) => p.id !== bio.id)).toBe(true)
    expect(pages.getPage(owner, copy.id).content).toBe(JSON.stringify(text))
    // the copies are new pages, not the old ones moved
    expect(new Set(pages.listPages(owner, person.id).map((p) => p.id)).size).toBe(10)
  })

  it('puts a nested copy right after its original, among the same parent’s pages', () => {
    const { person, ports } = family()
    pages.duplicatePage(owner, ports.id, 'Ports (copy)')
    expect(tree(person.id)).toEqual(['Bio', '-Ports', '-Ports (copy)', '-War', '--Letters', '-Photos'])
  })

  it('is one history entry, and one undo takes every copy away', () => {
    const { person, bio } = family()
    const before = settings.listHistory(owner).length
    pages.duplicatePage(owner, bio.id, 'Bio (copy)')
    const entries = settings.listHistory(owner)
    expect(entries.length).toBe(before + 1)
    core.undo(owner, entries[0].id, 'undo')
    expect(tree(person.id)).toEqual(['Bio', '-Ports', '-War', '--Letters', '-Photos'])
  })

  it('leaves the original and its pages alone', () => {
    const { person, war, letters } = family()
    pages.duplicatePage(owner, war.id, 'War (copy)')
    expect(pages.getPage(owner, war.id).title).toBe('War')
    expect(pages.listPages(owner, person.id).find((p) => p.id === letters.id)?.parentPageId).toBe(war.id)
  })

  it('is refused to a reader', () => {
    const { bio } = family()
    expect(() => pages.duplicatePage(reader, bio.id, 'x')).toThrow()
  })
})

describe('a new page left blank', () => {
  const entries = () => settings.listHistory(owner).length

  it('is deleted without a trace: no page, no history entry', () => {
    const person = people.createPerson(owner, { givenName: 'Blank', surname: 'Leaver' })
    const before = entries()
    const fresh = pages.createPage(owner, { personId: person.id, title: '' })
    expect(entries()).toBe(before + 1)
    pages.deletePage(owner, fresh.id)
    expect(pages.listPages(owner, person.id)).toHaveLength(0)
    expect(entries()).toBe(before)
  })

  it('is a normal, undoable delete once somebody wrote in it', () => {
    const person = people.createPerson(owner, { givenName: 'Typed', surname: 'Leaver' })
    const fresh = pages.createPage(owner, { personId: person.id, title: '' })
    pages.updatePage(owner, fresh.id, { content: text })
    const before = entries()
    pages.deletePage(owner, fresh.id)
    expect(entries()).toBe(before + 1)
    core.undo(owner, settings.listHistory(owner)[0].id, 'undo')
    expect(pages.getPage(owner, fresh.id).content).toContain('Letters')
  })

  it('is a normal delete when something else happened after it, or when it is not blank', () => {
    const person = people.createPerson(owner, { givenName: 'Later', surname: 'Leaver' })
    // The first page is the main page and stays; the second is the one deleted after something else happened.
    pages.createPage(owner, { personId: person.id, title: '' })
    const second = pages.createPage(owner, { personId: person.id, title: '' })
    pages.createPage(owner, { personId: person.id, title: '' })
    const before = entries()
    pages.deletePage(owner, second.id)
    expect(entries()).toBe(before + 1)
    const titled = pages.createPage(owner, { personId: person.id, title: 'Named' })
    const mid = entries()
    pages.deletePage(owner, titled.id)
    expect(entries()).toBe(mid + 1)
  })

  it("is not swept away by somebody else's delete", () => {
    const person = people.createPerson(owner, { givenName: 'Other', surname: 'Leaver' })
    const fresh = pages.createPage(owner, { personId: person.id, title: '' })
    const editor: Actor = { userId: 'e', name: 'Editor', role: 'editor', personId: null }
    const before = entries()
    pages.deletePage(editor, fresh.id)
    expect(entries()).toBe(before + 1)
  })
})
