import type { DemoCommand, DemoResponse } from './protocol'

/** One client owns one worker; a failed or closed worker rejects every waiting caller. */
export class BrowserDemoClient {
  private nextId = 0
  private closed = false
  private pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>()

  private worker: Worker
  constructor(worker: Worker) {
    this.worker = worker
    worker.addEventListener('message', (event: MessageEvent<DemoResponse>) => {
      const pending = this.pending.get(event.data.id)
      if (!pending) return
      this.pending.delete(event.data.id)
      if (event.data.error) pending.reject(Object.assign(new Error(event.data.error), { status: event.data.status, words: event.data.words }))
      else pending.resolve(event.data.result)
    })
    worker.addEventListener('error', () => this.close(new Error('The demo worker stopped unexpectedly')))
    worker.addEventListener('messageerror', () => this.close(new Error('The demo worker sent an unreadable response')))
  }

  request<T>(command: DemoCommand): Promise<T> {
    if (this.closed) return Promise.reject(new Error('The demo worker is closed'))
    const id = ++this.nextId
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: (value) => resolve(value as T), reject })
      try { this.worker.postMessage({ ...command, id }) }
      catch (error) {
        this.pending.delete(id)
        reject(error instanceof Error ? error : new Error(String(error)))
      }
    })
  }

  close(reason = new Error('The demo worker is closed')) {
    if (this.closed) return
    this.closed = true
    this.worker.terminate()
    for (const { reject } of this.pending.values()) reject(reason)
    this.pending.clear()
  }
}
