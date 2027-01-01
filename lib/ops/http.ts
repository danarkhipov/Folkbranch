// Calls from the server to an outside service, written once: a deadline, and one readable error when it cannot be reached.
import { callOut, ownService } from '../outbound'
import { OpError } from './core'
import { tell } from './settings'

/**
 * Asks a service. `known` are the addresses written in this app; any other was typed by the owner, so it goes through the
 * guard of lib/outbound.ts: their own server at home works, a cloud's metadata service does not, and no redirect is followed.
 * The service's answer, or a 502 an owner can read when there is none (wrong address, no internet, no answer in time).
 */
export const askService = (known: readonly string[]) => async (url: string, init: RequestInit, timeout = 30_000) => {
  const options = { ...init, signal: AbortSignal.timeout(timeout) }
  const ours = known.some((base) => base && url.startsWith(`${base.replace(/\/+$/, '')}/`))
  const res = await (ours ? fetch(url, options) : Promise.resolve().then(() => { const u = new URL(url); return callOut(u, options, ownService(u)) })).catch(() => null)
  if (!res) throw new OpError(502, tell('Could not reach the service. Check the address and the server\'s internet'))
  return res
}
