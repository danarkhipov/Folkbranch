// A family too large to draw quickly: the opening says so, so the wait is not taken for a frozen page.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { LoaderScreen } from '../components/ui/loader'

describe('the opening screen', () => {
  it('shows the sentence it is given under the mark', () => {
    const html = renderToStaticMarkup(createElement(LoaderScreen, { ready: false, label: 'Loading', cover: true, note: 'This is a very large tree.' }))
    expect(html).toContain('data-loader-note')
    expect(html).toContain('This is a very large tree.')
    expect(renderToStaticMarkup(createElement(LoaderScreen, { ready: false, label: 'Loading' }))).not.toContain('data-loader-note')
  })
})
