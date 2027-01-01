import { expect, it } from 'vitest'
import nextConfig from '../next.config'

it('allows both maps to draw from the bundled atlas without permitting third-party image requests', async () => {
  const headers = (await nextConfig('phase-development-server').headers!())[0].headers
  const header = (key: string) => headers.find((h) => h.key === key)!.value
  expect(header('Referrer-Policy')).toBe('no-referrer')
  const images = header('Content-Security-Policy').split(';').map(s => s.trim()).find(s => s.startsWith('img-src '))
  expect(images).toBe("img-src 'self' data: blob:")
})
