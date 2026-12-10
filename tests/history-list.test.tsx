// The history list on the page: the changes take the width, the ways back are small buttons with names, and each rule of who may press them holds.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import { HistoryList } from '@/components/side-panels'
import { App, type AppCtx } from '@/lib/client'
import type { HistoryEntry, Person, Role } from '@/lib/types'

const person = (id: string, givenName: string, surname: string) => ({ id, givenName, surname }) as Person
const byId = new Map([person('a', 'Анна', 'Белова'), person('b', 'Борис', 'Белов')].map((p) => [p.id, p]))
const entry = (id: string, extra: Partial<HistoryEntry> = {}): HistoryEntry => ({ id, at: Date.UTC(2026, 11, 5, 20, 50), actorName: 'Даниил', userId: 'u', byAgent: false, summary: id, personIds: [], undoOf: null, undoneAt: null, ...extra })

const draw = (rows: HistoryEntry[], { role = 'owner' as Role, selfId = undefined as string | undefined } = {}) => {
  const app = { t: (k: string) => k, me: { id: 'u', name: 'Даниил', role, personId: null }, canEdit: role !== 'reader', lang: 'en', dates: { format: 'auto', lang: 'en' }, byId, focus: () => {}, notify: () => {}, confirm: async () => false } as unknown as AppCtx
  return renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(App.Provider, { value: app }, createElement(HistoryList, { rows, selfId, search: true }))))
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

  it('gives the owner two named buttons, an editor one, a reader none', () => {
    const count = (html: string, label: string) => html.split(`aria-label="${label}"`).length - 1
    const owner = draw([link]), editor = draw([link], { role: 'editor' }), reader = draw([link], { role: 'reader' })
    expect([count(owner, 'Roll back this change'), count(owner, 'Roll back to this point')]).toEqual([1, 1])
    expect([count(editor, 'Roll back this change'), count(editor, 'Roll back to this point')]).toEqual([1, 0])
    expect([count(reader, 'Roll back this change'), count(reader, 'Roll back to this point')]).toEqual([0, 0])
    // The hint under the name says what the button does.
    expect(owner).toContain('data-hint="Takes back this change and every change after it. You will be asked first."')
  })

  it('writes the ways back out for a finger, and the owner alone gets "to here"', () => {
    const buttons = (html: string) => [...html.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((m) => m[1]).filter(Boolean)
    expect(buttons(draw([link]))).toEqual(['Undo', 'Roll back to here'])
    expect(buttons(draw([link], { role: 'editor' }))).toEqual(['Undo'])
    expect(buttons(draw([link], { role: 'reader' }))).toEqual([])
  })

  it('a change taken back is struck through and can be brought back; the line that took it back has no buttons', () => {
    const html = draw([entry('2', { kind: 'undo', summary: 'Отменено: Новая связь', undoOf: '1' }), { ...link, undoneAt: 5 }])
    expect(html.split('aria-label="Bring this change back"').length - 1).toBe(1)
    expect(html).toContain('line-through')
    expect(html).toContain('Rolled back')
    expect(html).not.toContain('aria-label="Roll back this change"')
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
