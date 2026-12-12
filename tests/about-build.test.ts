import { describe, expect, it } from 'vitest'
import { aboutFrom } from '../lib/about-build'

describe('about info from package.json', () => {
  it('is the version and the website, and nothing the card does not show', () => {
    expect(aboutFrom({ version: '2.0.0', homepage: 'https://h.test', license: 'MIT' } as { version: string; homepage?: string })).toEqual({ version: '2.0.0', homepage: 'https://h.test' })
    expect(aboutFrom({ version: '2.0.0' })).toEqual({ version: '2.0.0', homepage: '' })
  })
})
