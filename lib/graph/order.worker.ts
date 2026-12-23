// The search for who stands where in each row, off the page's thread: see order-ahead.ts.
import { findOrder, type OrderInput } from './layout'

const scope = self as unknown as { postMessage: (m: unknown) => void; onmessage: ((e: MessageEvent<OrderInput>) => void) | null }
scope.onmessage = (e) => {
  // A dedicated worker hears only the page that made it; this says so, and ignores a message from any other origin.
  if (e.origin && e.origin !== (self as unknown as { location: { origin: string } }).location.origin) return
  scope.postMessage(findOrder(e.data))
}
