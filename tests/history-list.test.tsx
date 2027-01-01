// The history list on the page: the changes take the width, the ways back are small buttons with names, and each rule of who may press them holds.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { HistoryList } from '@/components/side-panels'
import { AppProvider, type AppCtx } from '@/lib/client'
import type { HistoryEntry, Person, Role } from '@/lib/types'

// A real dropdown is portalled only after a click. Expose its children for the role checks in static markup.
vi.mock('@/components/ui/menu', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/components/ui/menu')>(),
  MenuContent: ({ children }: { children: React.ReactNode }) => createElement('div', { role: 'menu' }, children),
  MenuItem: ({ children, title }: { children: React.ReactNode; title?: string }) => createElement('div', { role: 'menuitem', title }, children),
}))

const person = (id: string, givenName: string, surname: string) => ({ id, givenName, surname }) as Person
const byId = new Map([person('a', 'Анна', 'Белова'), person('b', 'Борис', 'Белов')].map((p) => [p.id, p]))
const entry = (id: string, extra: Partial<HistoryEntry> = {}): HistoryEntry => ({ id, at: Date.UTC(2026, 11, 5, 20, 50), actorName: 'Даниил', userId: 'u', byAgent: false, summary: id, personIds: [], undoOf: null, undoneAt: null, ...extra })

const draw = (rows: HistoryEntry[], { role = 'owner' as Role, selfId = undefined as string | undefined } = {}) => {
  const app = { t: (k: string) => k, me: { id: 'u', name: 'Даниил', role, personId: null }, canEdit: role !== 'reader', lang: 'en', dates: { format: 'auto', lang: 'en' }, byId, focus: () => {}, notify: () => {}, confirm: async () => false } as unknown as AppCtx
  return renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(AppProvider, { value: app }, createElement(HistoryList, { rows, selfId }))))
}

const link = entry('1', { kind: 'relation', summary: 'Новая связь: Анна Белова — Борис Белов', personIds: ['a', 'b'] })

describe('the history list', () => {
  it('makes every name in a line a link to that card, and leaves the rest as text', () => {
    const html = draw([link])
    expect(html).toContain('Новая связь: <a href="?p=a"')
    expect(html).toMatch(/<a href="\?p=b"[^>]*>Борис Белов<\/a>/)
  })

  it('in a card, does not link the person to their own card', () => {
    const html = draw([link], { selfId: 'a' })
    expect(html).not.toContain('href="?p=a"')
    expect(html).toContain('href="?p=b"')
  })

  it('a line that names nobody it can find is itself the link when it is about one person', () => {
    expect(draw([entry('1', { summary: 'Белова А.: Рождение', personIds: ['a'] })])).toMatch(/<a href="\?p=a"[^>]*>Белова А\.: Рождение<\/a>/)
  })

  it('offers undo on the row and reserves the archive rollback menu for the owner', () => {
    const items = (html: string) => [...html.matchAll(/<div role="menuitem"[^>]*>([^<]+)<\/div>/g)].map((m) => m[1])
    const owner = draw([link]), editor = draw([link], { role: 'editor' }), reader = draw([link], { role: 'reader' })
    expect(owner.match(/aria-haspopup="menu"/g)).toHaveLength(1)
    expect(items(owner)).toEqual(['Roll back to here'])
    for (const editable of [owner, editor]) expect(editable).toContain('aria-label="Roll back this change"')
    expect(editor).not.toContain('aria-haspopup="menu"')
    const card = draw([link], { selfId: 'a' })
    expect(card).not.toContain('Roll back to here')
    expect(card).toContain('aria-label="Roll back this change"')
    expect(reader).not.toContain('Roll back this change')
    expect(reader).not.toContain('aria-haspopup="menu"')
    expect(items(reader)).toEqual([])
    expect(owner).toContain('title="Takes back this change and every change after it. You will be asked first."')
  })

  it('a change taken back is struck through and can be brought back; the line that took it back has no buttons', () => {
    const html = draw([entry('2', { kind: 'undo', summary: 'Отменено: Новая связь', undoOf: '1' }), { ...link, undoneAt: 5 }])
    expect(html).not.toContain('aria-haspopup="menu"')
    expect(html.match(/aria-label="Bring this change back"/g)).toHaveLength(1)
    expect(html).toContain('line-through')
    expect(html).toContain('Rolled back')
    expect(html).not.toContain('Roll back this change')
  })

  it('shows what changed under the line and folds a long list away', () => {
    const details = Array.from({ length: 9 }, (_, i) => ({ label: `Поле ${i}`, before: 'было', after: 'стало' }))
    const html = draw([entry('1', { kind: 'person', summary: 'Анна Белова', personIds: ['a'], details })])
    expect(html).toContain('Поле 3')
    expect(html).not.toContain('Поле 4')
    expect(html).toContain('More: 5')
    expect(draw([entry('1', { details: details.slice(0, 5) })])).toContain('Поле 4')
  })

  it('marks what a program did and groups the days under their own headings', () => {
    const html = draw([entry('2', { byAgent: true }), entry('1', { at: Date.UTC(2026, 10, 1, 9) })])
    expect(html).toContain('agent')
    expect(html.split('<h4').length - 1).toBe(2)
  })
})

it('shows the changed words and omits the card owner in the page title', () => {
  const html = draw([entry('1', { kind: 'page', pageIcon: 'lucide:book', summary: 'Анна Белова: «Биография»', personIds: ['a'], details: [{ label: 'Изменён абзац', before: 'Жила в Туле.', after: 'Жила в Москве.', prose: true }] })], { selfId: 'a' })
  expect(html).not.toContain('Анна Белова')
  expect(html).toContain('data-icon="book"')
  expect(html).toMatch(/Жила в <del[^>]*>Туле<\/del><ins[^>]*>Москве<\/ins>\./)
})

it('shows both sides of a long replacement and filters within a card', () => {
  const before = 'Before '.repeat(10) + 'oldEnding'
  const after = 'After '.repeat(10) + 'newEnding'
  const row = entry('a', { kind: 'story', details: [{ label: 'Text', before, after, prose: true }] })
  const html = draw([row, link, entry('b', { actorName: 'Another editor', userId: 'v' })], { selfId: 'a' })
  expect(html).toContain('oldEnding')
  expect(html).toContain('newEnding')
  expect(html).toContain('aria-label="All authors"')
  expect(html).toContain('aria-label="All changes"')
  expect(html).toContain('aria-label="Search the history"')
})

it('keeps a long archive searchable without rendering every row', () => {
  const html = draw(Array.from({ length: 100 }, (_, n) => entry(String(n))))
  expect(html.match(/group\/row/g)).toHaveLength(25)
  expect(html).toContain('aria-label="Next page"')
  expect(html).toContain('Show older changes')
})

it('keeps a correction at the end of a long paragraph visible in the preview', () => {
  const start = 'Earlier sentences. '.repeat(45)
  const html = draw([entry('long', { details: [{ label: 'Text', before: start + 'East', after: start + 'West', prose: true }] })])
  expect(html).not.toContain(start)
  expect(html).toMatch(/<del[^>]*>East<\/del><ins[^>]*>West<\/ins>/)
  expect(html).toContain('Show full text')
})
