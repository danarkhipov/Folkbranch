// Calls from the server to an outside service, written once: a deadline, and one readable error when it cannot be reached.
import { OpError } from './core'
import { tell } from './settings'

/** The service's answer; a 502 an owner can read when there is none (wrong address, no internet, no answer in time). */
export async function askService(url: string, init: RequestInit, timeout = 30_000) {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeout) }).catch(() => null)
  if (!res) throw new OpError(502, tell('Could not reach the service. Check the address and the server\'s internet'))
  return res
}
