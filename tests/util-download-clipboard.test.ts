// lib/util/download.ts and lib/util/clipboard.ts: the two browser helpers that replaced hand-written copies.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { copyText } from '@/lib/util/clipboard'
import { saveBlob } from '@/lib/util/download'

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

describe('saveBlob', () => {
  it('clicks a link to the file and lets the address go after the wait', () => {
    vi.useFakeTimers()
    const link = { href: '', download: '', click: vi.fn() }
    vi.stubGlobal('document', { createElement: vi.fn(() => link) })
    const create = vi.fn(() => 'blob:x'), revoke = vi.fn()
    vi.stubGlobal('URL', { createObjectURL: create, revokeObjectURL: revoke })
    saveBlob('{"a":1}', 'a.json', { type: 'application/json', revokeMs: 1000 })
    expect(link).toMatchObject({ href: 'blob:x', download: 'a.json' })
    expect(link.click).toHaveBeenCalledOnce()
    const made = (create.mock.calls[0] as unknown as [Blob])[0]
    expect(made.type).toBe('application/json')
    expect(revoke).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1000)
    expect(revoke).toHaveBeenCalledWith('blob:x')
  })

  it('keeps a blob as it is', () => {
    const link = { href: '', download: '', click: vi.fn() }
    vi.stubGlobal('document', { createElement: () => link })
    const create = vi.fn(() => 'blob:y')
    vi.stubGlobal('URL', { createObjectURL: create, revokeObjectURL: vi.fn() })
    const blob = new Blob(['x'], { type: 'text/plain' })
    saveBlob(blob, 'x.txt')
    expect((create.mock.calls[0] as unknown as [Blob])[0]).toBe(blob)
  })
})

describe('copyText', () => {
  it('uses the clipboard when there is one', async () => {
    const writeText = vi.fn(async () => {})
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    expect(await copyText('hello')).toBe(true)
    expect(writeText).toHaveBeenCalledWith('hello')
  })

  it('falls back to a hidden textarea and says whether the browser copied', async () => {
    vi.stubGlobal('navigator', {})
    for (const result of [true, false]) {
      const area = { value: '', style: { cssText: '' }, setAttribute: vi.fn(), select: vi.fn(), remove: vi.fn() }
      vi.stubGlobal('document', { createElement: () => area, body: { appendChild: vi.fn() }, execCommand: vi.fn(() => result) })
      expect(await copyText('plain')).toBe(result)
      expect(area.value).toBe('plain')
      expect(area.remove).toHaveBeenCalled()
    }
  })

  it('is false, not an error, when nothing works', async () => {
    vi.stubGlobal('navigator', {})
    vi.stubGlobal('document', { createElement: () => { throw new Error('no dom') } })
    expect(await copyText('x')).toBe(false)
  })
})
