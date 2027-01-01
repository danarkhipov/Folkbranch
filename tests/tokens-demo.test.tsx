// In the public demo the keys screen does not offer the form for a new key, which the demo refuses, and says so in a line.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, describe, expect, it } from 'vitest'
import { AppProvider, type AppCtx } from '../lib/client'
import { translate } from '../lib/i18n'
import { TokensTab } from '../components/settings/tokens'

const SAY = 'The demo does not make keys: install your own copy to connect a program.'

/** The settings are client-only, so the page has a document: the demo's banner is in it, or not. */
function render(demo: boolean, lang: 'en' | 'ru' = 'en') {
  const qc = new QueryClient()
  qc.setQueryData(['tokens'], [])
  ;(globalThis as { document?: unknown }).document = { querySelector: (sel: string) => (demo && sel === '[data-demo-banner]' ? {} : null) }
  const ctx = { t: (k: string) => translate(lang, k), lang, confirm: async () => true } as unknown as AppCtx
  return renderToStaticMarkup(createElement(QueryClientProvider, { client: qc }, createElement(AppProvider, { value: ctx }, createElement(TokensTab))))
}
afterEach(() => { delete (globalThis as { document?: unknown }).document })

describe('the keys screen in the demo', () => {
  it('hides the new-key form and says why, in English and in Russian', () => {
    const html = render(true)
    expect(html).toContain(SAY)
    expect(html).not.toContain('New key')
    expect(html).not.toContain('<form')
    expect(html).toContain('Keys in use')
    const ru = render(true, 'ru')
    expect(ru).toContain('В демо ключи не создаются')
    expect(ru).not.toContain('<form')
  })
  it('keeps the form for a real install', () => {
    const html = render(false)
    expect(html).toContain('New key')
    expect(html).toContain('<form')
    expect(html).not.toContain(SAY)
  })
})
