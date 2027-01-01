// The demo family in every other language of the app: its own words, the same people, pages and mentions.
import { describe, expect, it } from 'vitest'
import { loadDemo } from '../lib/demo'
import { getDb, schema } from '../lib/db'
import { TEXTS } from '../lib/demo-data/demo-text'
import { LANGS } from '../lib/languages'

type Node = { type?: string; text?: string; props?: { label?: string }; content?: Node[] }
const nodes = (list: Node[]): Node[] => list.flatMap((n) => [n, ...nodes(n.content ?? [])])

describe('the demo family in every language', () => {
  it.each(LANGS.filter((l) => l !== 'ru' && l !== 'en'))('%s: every person, page and mention arrives in that language', async (lang) => {
    getDb()
    const ids = await loadDemo('demo-languages', 'Demo', lang)
    const people = new Set(ids.people.values())
    const persons = getDb().select().from(schema.persons).all().filter((p) => people.has(p.id))
    const pages = getDb().select().from(schema.pages).all().filter((p) => people.has(p.personId))
    expect(persons).toHaveLength(ids.people.size)
    expect(pages).toHaveLength(Object.values(TEXTS).reduce((n, t) => n + t.pages.length, 0))
    const byId = new Map(persons.map((p) => [p.id, p]))
    for (const page of pages) {
      const content = nodes(JSON.parse(page.content) as Node[])
      expect(content.length, page.title).toBeGreaterThan(0)
      // No page is left in English: its words are the language's own.
      const own = content.map((n) => n.text ?? '').join(' ')
      const english = TEXTS[[...ids.people].find(([, id]) => id === page.personId)![0]].pages.flatMap((p) => p.blocks.en.map((b) => ('p' in b ? b.p.filter((x) => typeof x === 'string').join('') : 'h' in b ? b.h : 'q' in b ? b.q : '')))
      for (const sentence of english.filter((s) => s.length > 30)) expect(own, `${lang} ${page.title}`).not.toContain(sentence)
      for (const n of content.filter((c) => c.type === 'mention')) expect(n.props?.label, page.title).toBeTruthy()
    }
    // Ukrainian writes the people and places in its own letters.
    if (lang === 'uk') {
      const places = getDb().select().from(schema.places).all().filter((p) => new Set(ids.places.values()).has(p.id))
      for (const p of persons) expect(`${p.givenName} ${p.surname} ${p.maidenName} ${p.birthPlace}`, p.givenName).not.toMatch(/[A-Za-z]/)
      for (const p of places) expect(p.name).not.toMatch(/[A-Za-z]/)
    }
    expect(byId.size).toBe(persons.length)
  }, 120_000)
})
