// The GeoNames extract is large: whoever asks first, it is unpacked off the main thread, so others are answered meanwhile.
import zlib from 'node:zlib'
import { describe, expect, it, vi } from 'vitest'
import { TOOLS } from '../lib/ops/tools'
import type { Actor } from '../lib/ops/core'

const program: Actor = { userId: 'key', name: 'Program', role: 'editor', personId: null, tokenId: 'key' }

describe('get_place_suggestions, asked before anyone opened the places', () => {
  it('reads the extract without holding up the server', async () => {
    const sync = vi.spyOn(zlib, 'gunzipSync')
    const tool = TOOLS.find((t) => t.name === 'get_place_suggestions')!
    let beats = 0
    const beat = setInterval(() => beats++, 1)
    const answer = await tool.run(program, { name: 'Nowhere' }) as { snapshot: string | null }
    clearInterval(beat)
    expect(answer.snapshot).toBeTruthy()
    expect(sync).not.toHaveBeenCalled()
    // A timer got its turn while the answer was being made.
    expect(beats).toBeGreaterThan(0)
  }, 60_000)
})
