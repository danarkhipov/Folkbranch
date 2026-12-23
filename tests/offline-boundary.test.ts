import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import * as vm from 'node:vm'
import { describe, expect, it, vi } from 'vitest'

const root = process.cwd()

describe('private archive offline boundary', () => {
  it('does not put private API responses in the service worker cache', () => {
    const source = readFileSync(resolve(root, 'public/sw.js'), 'utf8')
    type FetchEvent = { request: Request; respondWith: (response: Response | Promise<Response>) => void }
    const listeners = new Map<string, (event: FetchEvent) => void>()
    const cached: string[] = []
    const worker = {
      location: { origin: 'https://family.test' },
      addEventListener: (type: string, fn: (event: FetchEvent) => void) => listeners.set(type, fn),
      skipWaiting: () => Promise.resolve(),
      clients: { claim: () => Promise.resolve() },
    }
    const cacheStorage = {
      open: async () => ({
        match: async () => undefined,
        put: async (request: Request) => { cached.push(request.url) },
        keys: async () => [],
        delete: async () => true,
      }),
      keys: async () => [],
      match: async () => undefined,
    }
    const context = { self: worker, caches: cacheStorage, URL, Promise, fetch: vi.fn() }
    // The service worker is classic JavaScript and has no imports or writes during registration.
    vm.runInNewContext(source, context)

    let responseHandlerCalled = false
    listeners.get('fetch')!({
      request: new Request('https://family.test/api/v1/media/synthetic-photo/file'),
      respondWith: () => { responseHandlerCalled = true },
    })

    expect(responseHandlerCalled).toBe(false)
    expect(context.fetch).not.toHaveBeenCalled()
    expect(cached).toEqual([])
  })

  it('explains local pending edits and uncached pages and photos on the offline screen', () => {
    const html = readFileSync(resolve(root, 'public/offline.html'), 'utf8')
    expect(html).toContain('Unsynced changes stay in this browser.')
    expect(html).toContain('Pages and photos you have not opened need a connection.')
    expect(html).toContain('The app’s offline cache does not contain archive data.')
    expect(html).toContain('Несинхронизированные изменения хранятся в этом браузере.')
    expect(html).toContain('Не открывавшиеся страницы и фото требуют связи.')
  })
})
