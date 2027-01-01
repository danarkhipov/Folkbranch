// The live line (/api/events): one account cannot fill every place, and every stream says it must not be compressed or held.
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { closeAll, isFull, join, leave, MAX_PER_ACCOUNT, STREAM_HEADERS, type LiveClient } from '../lib/live'

const made: LiveClient[] = []
function client(userId: string, id = `${userId}-${made.length}`) {
  const sent: string[] = []
  let closed = false
  const c: LiveClient = { id, userId, name: userId, focusId: null, canSee: () => true, seesAccounts: true, send: (t) => { sent.push(t) }, close: () => { closed = true } }
  made.push(c)
  return { c, sent, closed: () => closed }
}
afterEach(() => { for (const c of made.splice(0)) leave(c); closeAll() })

describe('live lines per account', () => {
  it('closes the oldest line of an account past its share, tells it why, and leaves the rest open', () => {
    const lines = Array.from({ length: MAX_PER_ACCOUNT }, () => client('anna'))
    lines.forEach((l) => join(l.c))
    expect(lines.every((l) => !l.closed())).toBe(true)
    const next = client('anna')
    join(next.c)
    expect(lines[0].closed()).toBe(true)
    expect(lines[0].sent.some((t) => t.startsWith('event: bye\n') && t.includes('too-many'))).toBe(true)
    expect(lines.slice(1).every((l) => !l.closed())).toBe(true)
    expect(next.closed()).toBe(false)
    // The newest ones stay: the next arrival takes the next oldest.
    const another = client('anna')
    join(another.c)
    expect(lines[1].closed()).toBe(true)
    expect(lines[2].closed()).toBe(false)
  })

  it('never touches another account\'s lines', () => {
    const boris = Array.from({ length: 3 }, () => client('boris'))
    boris.forEach((l) => join(l.c))
    for (let i = 0; i < MAX_PER_ACCOUNT * 2; i++) join(client('anna').c)
    expect(boris.every((l) => !l.closed() && !l.sent.some((t) => t.startsWith('event: bye')))).toBe(true)
  })

  it('says full only to an account with nothing of its own to give up', () => {
    // Many accounts with a full share each fill the server.
    for (let u = 0; !isFull('stranger') && u < 200; u++) for (let i = 0; i < MAX_PER_ACCOUNT; i++) join(client(`user${u}`).c)
    expect(isFull('stranger')).toBe(true)
    expect(isFull()).toBe(true)
    expect(isFull('user0')).toBe(false)
  })
})

describe('live stream headers', () => {
  it('are not cached, not transformed, not buffered', () => {
    expect(STREAM_HEADERS['Content-Type']).toBe('text/event-stream')
    expect(STREAM_HEADERS['Cache-Control']).toBe('no-cache, no-transform')
    expect(STREAM_HEADERS['X-Accel-Buffering']).toBe('no')
  })

  it('are what both stream routes send', () => {
    for (const file of ['../app/api/events/route.ts', '../lib/api/routes/sync.ts']) {
      const src = readFileSync(new URL(file, import.meta.url), 'utf8')
      expect(src, file).toContain('headers: STREAM_HEADERS')
      expect(src, file).not.toMatch(/text\/event-stream/)
    }
  })

  it('are kept out of the proxy\'s compression in the shipped Caddyfile, with flushing on', () => {
    for (const file of ['../Caddyfile']) {
      const src = readFileSync(new URL(file, import.meta.url), 'utf8')
      expect(src).toMatch(/@compressible not path[^\n]*\/api\/events[^\n]*\/api\/v1\/sync\/doc\/\*/)
      expect(src).toMatch(/encode @compressible /)
      expect(src).toMatch(/reverse_proxy @live[^\n]*\{[^}]*flush_interval -1/)
    }
    const install = readFileSync(new URL('../install.sh', import.meta.url), 'utf8')
    expect(install).toContain('encode @compressible zstd gzip')
    expect(install).toContain('flush_interval -1')
  })
})
