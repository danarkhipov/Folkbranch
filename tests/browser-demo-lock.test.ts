import { describe, expect, it } from 'vitest'
import { acquireDemoLock } from '../lib/browser-demo/lock'

describe('browser demo archive lock', () => {
  it('refuses a second tab without disturbing the owner, then permits a retry', async () => {
    let taken = false
    const locks = {
      request: async (_name: string, _options: unknown, callback: (lock: object | null) => Promise<void>) => {
        if (taken) return callback(null)
        taken = true
        try { await callback({}) } finally { taken = false }
      },
    } as unknown as LockManager
    const release = await acquireDemoLock(locks)
    await expect(acquireDemoLock(locks)).rejects.toThrow('another tab')
    release()
    await viTick()
    const retry = await acquireDemoLock(locks)
    retry()
  })
})

// Let the lock callback finish after the owner releases it.
async function viTick() { await new Promise((resolve) => setTimeout(resolve, 0)) }
