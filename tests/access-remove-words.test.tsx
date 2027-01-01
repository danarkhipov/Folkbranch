// Closing a person's access takes their conversations with the assistant with it: the question says so before the button
// is pressed, and so does the description of the API route.
import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { accessRoutes } from '@/lib/api/routes/access'
import { Access } from '@/components/settings/access'
import { AppProvider, type AppCtx } from '@/lib/client'
import { LANGS, SOURCE_LANG } from '@/lib/languages'
import { qk } from '@/lib/query-keys'
import { readTable } from '../scripts/i18n-lib'

const choices: { label: ReactNode; pick: () => void }[] = []
// A menu is portalled only after a click: its choices are collected here as the page is drawn.
vi.mock('@/components/ui/menu', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/components/ui/menu')>(),
  MenuContent: ({ children }: { children: ReactNode }) => createElement('div', null, children),
  MenuItem: ({ children, onSelect }: { children: ReactNode; onSelect: () => void }) => { choices.push({ label: children, pick: onSelect }); return null },
}))

const body = 'They can no longer sign in. Their edits stay. Their conversations with the AI assistant are deleted.'

describe('closing a person’s access', () => {
  it('asks first, and the question says the conversations with the assistant are deleted', () => {
    const asked: string[] = []
    const app = { t: (k: string) => k, me: { id: 'me', name: 'Owner', role: 'owner', personId: null }, lang: 'en', dates: { format: 'auto', lang: 'en' }, byId: new Map(), notify: () => {}, confirm: async (_title: string, _yes: string, text: string) => { asked.push(text); return false } } as unknown as AppCtx
    const client = new QueryClient()
    client.setQueryData(qk.access, { people: [{ id: 'u', name: 'Helen', role: 'reader', personId: null, devices: 0, can: { living: false, edit: 'no' } }], invites: [] })
    renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(AppProvider, { value: app }, createElement(Access))))
    choices.find((c) => c.label === 'Remove access')!.pick()
    expect(asked).toEqual([body])
  })

  it('has that sentence in every language, with «AI»', () => {
    for (const lang of LANGS.filter((l) => l !== SOURCE_LANG)) expect(readTable(lang)[body], lang).toMatch(/\bAI\b/)
  })

  it('says it in the API as well', () => {
    expect(accessRoutes.find((r) => r.method === 'DELETE' && r.path === 'users/:id')!.summary).toMatch(/conversations with the AI assistant are deleted/)
  })
})
