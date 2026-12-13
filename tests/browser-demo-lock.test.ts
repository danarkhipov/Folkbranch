import { describe, expect, it } from 'vitest'
import { acquireDemoLock } from '../lib/browser-demo/lock'

type LockCallback = (lock: object | null) => Promise<void>
type RequestOptions = { signal?: AbortSignal }

describe('browser demo archive lock', () => {
  it('waits briefly for a closing worker to release the lock and keeps the acquired lock', async () => {
    let taken = true
    let wakeWaiter: (() => void) | undefined
    const locks = {
      request: async (_name: string, options: RequestOptions, callback: LockCallback) => {
        if (taken) await new Promise<void>((resolve, reject) => {
          const abort = () => reject(new DOMException('Aborted', 'AbortError'))
          options.signal?.addEventListener('abort', abort, { once: true })
          wakeWaiter = () => {
            options.signal?.removeEventListener('abort', abort)
            resolve()
          }
        })
        taken = true
        try { await callback({}) } finally { taken = false }
      },
    } as unknown as LockManager

    setTimeout(() => { taken = false; wakeWaiter?.() }, 35)
    const release = await acquireDemoLock(locks)
    await new Promise((resolve) => setTimeout(resolve, 550))
    expect(taken).toBe(true)
    release()
    await tick()
    expect(taken).toBe(false)
  })

  it('refuses an active second tab without disturbing the owner, then permits a retry', async () => {
    let taken = false
    const locks = {
      request: async (_name: string, options: RequestOptions, callback: LockCallback) => {
        if (taken) await new Promise<void>((_resolve, reject) => {
          options.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
        })
        taken = true
        try { await callback({}) } finally { taken = false }
      },
    } as unknown as LockManager
    const release = await acquireDemoLock(locks)
    await expect(acquireDemoLock(locks)).rejects.toThrow('another tab')
    expect(taken).toBe(true)
    release()
    await tick()
    const retry = await acquireDemoLock(locks)
    retry()
  })
})

async function tick() { await new Promise((resolve) => setTimeout(resolve, 0)) }
