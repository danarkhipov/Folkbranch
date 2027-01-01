import { describe, expect, it } from 'vitest'
import { aboutFrom } from '../lib/about-build'

describe('about info from package.json', () => {
  it('is the version, the website and the source, and nothing the app does not show', () => {
    expect(aboutFrom({ version: '2.0.0', homepage: 'https://h.test', license: 'MIT', repository: { url: 'https://code.test/a/b.git' } } as Parameters<typeof aboutFrom>[0])).toEqual({ version: '2.0.0', homepage: 'https://h.test', source: 'https://code.test/a/b' })
    expect(aboutFrom({ version: '2.0.0' })).toEqual({ version: '2.0.0', homepage: '', source: '' })
  })
})
