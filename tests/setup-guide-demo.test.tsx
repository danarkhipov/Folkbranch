// In the public demo the setup guide hides the server's folder, disk space and the operator's advice, and still shows what is wrong.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, describe, expect, it } from 'vitest'
import { AppProvider, type AppCtx } from '../lib/client'
import { SetupGuide } from '../components/settings/setup-guide'

const status = { address: 'https://demo.example.test', addressWrong: 'https://other.example.test', insecure: true, dataDir: '/srv/folkbranch/data', freeBytes: 5 * 1024 ** 3, lowDisk: true, people: 3, users: 1, agents: 0, assistant: null, assistantOn: false, signIn: false, mcpUrl: 'https://demo.example.test/mcp' }

/** The settings are client-only, so the page has a document: the demo's banner is in it, or not. */
function render(demo: boolean) {
  const qc = new QueryClient()
  qc.setQueryData(['setup'], status)
  ;(globalThis as { document?: unknown }).document = { querySelector: (sel: string) => (demo && sel === '[data-demo-banner]' ? {} : null) }
  const ctx = { t: (k: string) => k, lang: 'en', confirm: async () => true, notify: () => {} } as unknown as AppCtx
  return renderToStaticMarkup(createElement(QueryClientProvider, { client: qc }, createElement(AppProvider, { value: ctx }, createElement(SetupGuide, {}))))
}
afterEach(() => { delete (globalThis as { document?: unknown }).document })

describe('the setup guide in the demo', () => {
  it('still shows the address step with its alerts, and hides only the folder, disk space and the operator hint', () => {
    const html = render(true)
    expect(html).toContain('Address and storage')
    expect(html).toContain('https://demo.example.test')
    expect(html).toContain('The settings name another address, so sign-in will not work')
    expect(html).toContain('https://other.example.test')
    expect(html).toContain('No https: sign-in links travel in the open')
    expect(html).toContain('The disk is almost full')
    expect(html).not.toContain('/srv/folkbranch/data')
    expect(html).not.toContain('Data is in')
    expect(html).not.toContain('free_available')
    expect(html).not.toContain('BETTER_AUTH_URL')
  })

  it('shows everything to the owner of a real install', () => {
    const html = render(false)
    expect(html).toContain('/srv/folkbranch/data')
    expect(html).toContain('free_available')
    expect(html).toContain('Change BETTER_AUTH_URL and restart the app.')
    expect(html).toContain('The disk is almost full')
  })
})
