// A file in the assistant's conversation is fetched or opened only when it is the person's own attachment.
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { FilePart } from '../components/assistant-file'

const show = (url: string, mediaType = 'image/png') => renderToStaticMarkup(<FilePart url={url} mediaType={mediaType} filename="scan.png" />)

describe('a file in the chat', () => {
  it('shows and opens the person\'s own attachment', () => {
    expect(show('/api/agent/files/abcdefghijkl')).toContain('src="/api/agent/files/abcdefghijkl"')
    expect(show('/api/agent/files/abcdefghijkl', 'application/pdf')).toContain('href="/api/agent/files/abcdefghijkl"')
  })
  it('only names a file at any other address', () => {
    for (const url of ['https://elsewhere.example/x.png', 'javascript:alert(1)', '//elsewhere.example/x', 'data:image/svg+xml,<svg/>']) {
      const html = show(url) + show(url, 'application/pdf')
      expect(html, url).not.toMatch(/(src|href)=/)
      expect(html).toContain('scan.png')
    }
  })
})
