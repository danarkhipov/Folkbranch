// The sign-out question reads who this account can come back as from what Settings already asked: one request, not two.
import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Account } from '@/components/settings/account'
import { AppProvider, type AppCtx } from '@/lib/client'
import { qk } from '@/lib/query-keys'

const pressed = vi.hoisted(() => ({ buttons: [] as { words: string; press?: () => unknown }[] }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }))
vi.mock('@/lib/sign-out', () => ({ signOut: vi.fn(async () => {}), signOutQuestions: () => [null, null], unsentAtSignOut: async () => [] }))
vi.mock('@/components/ui/button', () => ({
  buttonVariants: () => '',
  Button: ({ children, onClick }: { children: ReactNode; onClick?: () => unknown }) => { pressed.buttons.push({ words: [children].flat().filter((c) => typeof c === 'string').join('').trim(), press: onClick }); return null },
}))
vi.mock('@/components/settings/date-format', () => ({ DateFormatChoice: () => null }))
vi.mock('@/components/settings/assistant-shown', () => ({ AssistantShownChoice: () => null }))
vi.mock('@/components/person-pickers', () => ({ PersonPopover: () => null }))

afterEach(() => vi.unstubAllGlobals())

/** Draws the account section with `known` already answered, presses «Sign out on this device» and says what was asked. */
async function signOutAfter(known: boolean, answers: Record<string, unknown>) {
  const asked: string[] = []
  vi.stubGlobal('fetch', async (url: string) => { asked.push(url); return Response.json(answers[url]) })
  const questions: string[] = []
  const app = { t: (k: string) => k, me: { id: 'u', name: 'Helen', role: 'reader', personId: null }, lang: 'en', dates: { format: 'auto', lang: 'en' }, byId: new Map(), notify: () => {}, confirm: async (title: string) => { questions.push(title); return false } } as unknown as AppCtx
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: 15_000 } } })
  if (known) {
    client.setQueryData(qk.myAccounts, [])
    client.setQueryData(qk.myEmail, 'u1@guest.invalid')
  }
  pressed.buttons.length = 0
  renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(AppProvider, { value: app }, createElement(Account, { providers: { google: true } as never }))))
  await pressed.buttons.find((b) => b.words === 'Sign out on this device')!.press!()
  return { asked, questions }
}

describe('signing out from Settings', () => {
  it('asks for the session no second time when the page already has it, and still warns when there is no way back', async () => {
    const { asked, questions } = await signOutAfter(true, {})
    expect(asked).toEqual([])
    expect(questions).toEqual([expect.stringContaining('only come back with a new link')])
  })

  it('asks once for each when the page does not have them yet', async () => {
    const { asked, questions } = await signOutAfter(false, { '/api/auth/list-accounts': [], '/api/auth/get-session': { user: { email: 'u1@guest.invalid' } } })
    expect(asked.sort()).toEqual(['/api/auth/get-session', '/api/auth/list-accounts'])
    expect(questions).toHaveLength(1)
  })
})
