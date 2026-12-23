import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { expect, it, vi } from 'vitest'

it('only prepares the offline demo for messages from its own origin', async () => {
  const location = new URL('https://demo.example/demo-sw.js')
  const self = new EventTarget()
  const open = vi.fn(async () => ({ keys: async () => [] }))
  runInNewContext(readFileSync('scripts/demo-worker.js', 'utf8'), { self, location, caches: { open } })
  const postMessage = vi.fn()
  const waitUntil = vi.fn()
  const send = (origin: string) => self.dispatchEvent(Object.assign(new Event('message'), {
    origin, data: 'ru', ports: [{ postMessage }], waitUntil,
  }))

  send('https://demo.example:8443')
  send('null')
  send('')
  expect(open).not.toHaveBeenCalled()
  expect(waitUntil).not.toHaveBeenCalled()

  send(location.origin)
  expect(waitUntil).toHaveBeenCalledOnce()
  await waitUntil.mock.calls[0][0]
  expect(postMessage).toHaveBeenCalledWith('ready')
})
