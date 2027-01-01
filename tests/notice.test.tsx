// One look and one announcement for "what went wrong" and "worth knowing" (components/ui/notice.tsx).
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Notice } from '../components/ui/notice'

const html = (props: Parameters<typeof Notice>[0]) => renderToStaticMarkup(createElement(Notice, props))

describe('a notice', () => {
  it('announces an error and keeps quiet about a tip', () => {
    expect(html({ children: 'no' })).toBe('<p data-kit="notice" role="alert" class="text-xs text-destructive">no</p>')
    expect(html({ tone: 'info', boxed: true, children: 'tip' })).toBe('<p data-kit="notice" class="rounded-lg bg-muted px-3 py-2 text-xs text-ink-soft">tip</p>')
    expect(html({ role: 'status', size: 'inherit', children: 'w' })).toBe('<p data-kit="notice" role="status" class="text-destructive">w</p>')
  })
})
