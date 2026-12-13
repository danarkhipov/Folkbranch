// A worker runs one command at a time. This context must never be used in a
// concurrent server or by independent, overlapping async work.
export class AsyncLocalStorage<T> {
  private value: T | undefined
  getStore() { return this.value }
  run<R>(value: T, fn: () => R): R {
    const previous = this.value
    this.value = value
    try {
      const result = fn()
      if (result instanceof Promise) return result.finally(() => { this.value = previous }) as R
      this.value = previous
      return result
    } catch (error) {
      this.value = previous
      throw error
    }
  }
}
