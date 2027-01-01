// In the public demo the data settings do not offer a server copy or a restore, which the demo refuses, and say so in a line.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, describe, expect, it } from 'vitest'
import { AppProvider, type AppCtx } from '../lib/client'
import { translate } from '../lib/i18n'
import { Files } from '../components/settings/files'

const SAY = 'The demo cannot make a copy on the server or restore from a file.'

/** The settings are client-only, so the page has a document: the demo's banner is in it, or not. */
function render(demo: boolean, lang: 'en' | 'ru' = 'en') {
  const qc = new QueryClient()
  qc.setQueryData(['backups'], { on: true, last: null, count: 0, bytes: 0, keep: 7, problem: null })
  ;(globalThis as { document?: unknown }).document = { querySelector: (sel: string) => (demo && sel === '[data-demo-banner]' ? {} : null) }
  const ctx = { t: (k: string) => translate(lang, k), lang, canEdit: false, me: { role: 'owner' } } as unknown as AppCtx
  return renderToStaticMarkup(createElement(QueryClientProvider, { client: qc }, createElement(AppProvider, { value: ctx }, createElement(Files, { onText: () => {} }))))
}
afterEach(() => { delete (globalThis as { document?: unknown }).document })

describe('the data settings in the demo', () => {
  it('hides "Copy now" and the restore form, and says why where they would be', () => {
    const html = render(true)
    expect(html).not.toContain('Copy now')
    expect(html).not.toContain('Restore from a copy')
    expect(html).not.toContain('type="file"')
    // Once where the server copy button would be, once where the restore section would be.
    expect(html.split(SAY).length - 1).toBe(2)
    // What the demo does allow stays.
    expect(html).toContain('Download a full copy')
    expect(html).toContain('Download the .ged file')
  })
  it('says it in Russian too', () => {
    const html = render(true, 'ru')
    expect(html).toContain('В демо нельзя сделать копию на сервере или восстановить архив из файла.')
    expect(html).not.toContain('Восстановить из копии')
  })
  it('keeps both for the owner of a real install', () => {
    const html = render(false)
    expect(html).toContain('Copy now')
    expect(html).toContain('Restore from a copy')
    expect(html).not.toContain(SAY)
  })
})
