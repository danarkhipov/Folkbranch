// One tab stop for the four family views.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import { AppProvider, type AppCtx } from '../lib/client'
import { translate } from '../lib/i18n'
import { ViewTools } from '../components/view-tools'
import type { FamilyView } from '../components/use-map-view'

const render = (active: FamilyView, folded = false) => renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(AppProvider, { value: { t: (k: string) => translate('ru', k), graph: { persons: [], parentChild: [], unions: [] } } as unknown as AppCtx }, createElement(ViewTools, { phone: false, active, onChange: () => {}, onZoom: () => {}, folded }))))
const radios = (html: string) => [...html.matchAll(/<button[^>]*role="radio"[^>]*>/g)].map((m) => m[0])

describe('the family view switch', () => {
  it('is a radio group with all views and marks the one shown', () => {
    const views = ['tree', 'map', 'fan', 'timeline'] as const
    for (const active of views) {
      const html = render(active)
      expect(html).toMatch(/role="radiogroup"[^>]*aria-label="Как показать"/)
      expect(html).toContain('aria-label="Схема"')
      expect(html).toContain('aria-label="Карта"')
      expect(html).toContain('aria-label="Веер предков"')
      expect(html).toContain('aria-label="Лента времени"')
      expect(html.includes('aria-label="Приблизить"')).toBe(active === 'tree' || active === 'map')
      expect(radios(html)).toHaveLength(views.length)
      radios(html).forEach((button, i) => {
        expect(button).toContain(`aria-checked="${active === views[i]}"`)
        expect(button).toContain(`tabindex="${active === views[i] ? 0 : -1}"`)
      })
    }
  })
  it('hides with the other panels and cannot be reached while hidden', () => {
    expect(render('tree', true)).toMatch(/^<div inert="" class="[^"]*folded/)
    expect(render('tree')).not.toContain('inert')
  })
})
