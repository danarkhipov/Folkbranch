// The spinner's accessible name is in the page's language, and still works where there is no app context.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Spinner } from '../components/ui/spinner'

afterEach(() => vi.unstubAllGlobals())
const label = () => /aria-label="([^"]*)"/.exec(renderToStaticMarkup(createElement(Spinner)))![1]

describe('the loading spinner', () => {
  it('says "Loading" on the server, where there is no page yet', () => {
    expect(label()).toBe('Loading')
  })
  it('says it in the page language, with no app context around it', () => {
    vi.stubGlobal('document', { documentElement: { lang: 'ru' } })
    expect(label()).toBe('Загрузка')
    vi.stubGlobal('document', { documentElement: { lang: 'de' } })
    expect(label()).toBe('Wird geladen')
  })
})
