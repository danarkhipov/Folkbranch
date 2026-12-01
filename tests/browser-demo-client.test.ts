import { describe, expect, it } from 'vitest'
import { BrowserDemoClient } from '../lib/browser-demo/client'

class TestWorker extends EventTarget {
  sent: { id: number }[] = []
  terminated = false
  postMessage(message: { id: number }) { this.sent.push(message) }
  terminate() { this.terminated = true }
  reply(data: unknown) { this.dispatchEvent(new MessageEvent('message', { data })) }
}

describe('browser demo worker client', () => {
  it('matches responses to callers even when replies arrive out of order', async () => {
    const worker = new TestWorker()
    const client = new BrowserDemoClient(worker as unknown as Worker)
    const first = client.request<string>({ type: 'open' })
    const second = client.request<string>({ type: 'chronicle.list' })
    worker.reply({ id: worker.sent[1].id, result: 'second' })
    worker.reply({ id: worker.sent[0].id, result: 'first' })
    await expect(first).resolves.toBe('first')
    await expect(second).resolves.toBe('second')
    client.close()
    expect(worker.terminated).toBe(true)
  })

  it('rejects pending requests and future calls if the worker fails', async () => {
    const worker = new TestWorker()
    const client = new BrowserDemoClient(worker as unknown as Worker)
    const pending = client.request({ type: 'open' })
    worker.dispatchEvent(new Event('error'))
    await expect(pending).rejects.toThrow('stopped unexpectedly')
    await expect(client.request({ type: 'open' })).rejects.toThrow('closed')
    expect(worker.terminated).toBe(true)
  })

  it('preserves the status of rejected local API requests', async () => {
    const worker = new TestWorker()
    const client = new BrowserDemoClient(worker as unknown as Worker)
    const pending = client.request({ type: 'api', method: 'POST', path: 'persons', json: {} })
    worker.reply({ id: worker.sent[0].id, error: 'Invalid value', status: 400 })
    await expect(pending).rejects.toMatchObject({ message: 'Invalid value', status: 400 })
    client.close()
  })
})
