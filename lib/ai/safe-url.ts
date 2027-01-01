// An address the owner typed for an AI provider of their own, and the one way the server may call it. The server holds
// the owner's key and sends it to this address, so the address is checked twice: as written, and again at the moment
// of connecting, when the name has become a number (a name can be made to point somewhere else after it was checked).
import net from 'node:net'
import { callOut, isSelf, looksLocal, METADATA_NAMES, placeOf, Refused, unbracket } from '../outbound'

export type UrlProblem = 'form' | 'scheme' | 'credentials' | 'insecure' | 'forbidden' | 'self'

export type Checked = { ok: true; url: string } | { ok: false; problem: UrlProblem }

/**
 * The address as written: https, or http for a server on this machine or a home network. No sign-in details, no
 * query. The place it leads to is checked again when connecting.
 */
export function checkBaseUrl(raw: string): Checked {
  let u: URL
  try { u = new URL(raw.trim()) } catch { return { ok: false, problem: 'form' } }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return { ok: false, problem: 'scheme' }
  if (u.username || u.password) return { ok: false, problem: 'credentials' }
  if (u.search || u.hash) return { ok: false, problem: 'form' }
  const host = unbracket(u.hostname.toLowerCase())
  if (!host || METADATA_NAMES.has(host) || host.endsWith('.internal')) return { ok: false, problem: 'forbidden' }
  if (net.isIP(host) && placeOf(host) === 'blocked') return { ok: false, problem: 'forbidden' }
  if (isSelf(u)) return { ok: false, problem: 'self' }
  if (u.protocol === 'http:' && !looksLocal(host)) return { ok: false, problem: 'insecure' }
  return { ok: true, url: `${u.origin}${u.pathname.replace(/\/+$/, '')}` }
}

/** Where a key may be left out: a server on this machine or a home network. */
export const keyOptional = (url: string) => { try { return looksLocal(new URL(url).hostname) } catch { return false } }

/**
 * `fetch` for a provider of the owner's own: only to the address checked above, with the name resolved and checked
 * again on connecting, no redirects followed (a redirect would carry the key to another server), and a time limit.
 * A 3xx answer comes back as it is, with no body, for the caller to call an error.
 */
export async function safeFetch(input: string | URL | Request, init: RequestInit = {}): Promise<Response> {
  const target = new URL(typeof input === 'string' || input instanceof URL ? input : input.url)
  if (target.username || target.password) throw new Refused('address refused')
  const first = checkBaseUrl(`${target.origin}${target.pathname}`)
  if (!first.ok) throw new Refused('address refused')
  const plain = target.protocol === 'http:'
  // Plain http is for a machine that is ours; a name that leads to the open internet is not.
  const allow = (address: string) => { const place = placeOf(address); return place !== 'blocked' && !isSelf(target, address) && (!plain || place === 'loopback' || place === 'private') }
  return callOut(target, { ...init, headers: init.headers ?? (input instanceof Request ? input.headers : undefined) }, allow)
}
