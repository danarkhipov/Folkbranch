import { describe, expect, it } from 'vitest'
import { storageOpenStatus, storageUnavailableMessage } from '../lib/browser-demo/open-error'

describe('browser preview storage errors', () => {
  it('identifies browser storage failures without masking other errors', () => {
    for (const name of ['UnknownError', 'NotAllowedError', 'SecurityError']) expect(storageOpenStatus({ name })).toBe(503)
    expect(storageOpenStatus(new Error('migration failed'))).toBeUndefined()
    expect(storageUnavailableMessage('en')).toContain('regular window')
    expect(storageUnavailableMessage('ru')).toContain('обычное окно')
  })
})
