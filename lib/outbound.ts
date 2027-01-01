// Where the server may call by itself, asked in one place by everything that calls an address someone typed: a provider of the
// owner's own, speech, faces, mail, and a photo given by a link. An address is judged at the moment of connecting, when a
// name has become a number, so a name cannot answer differently the second time.
import dns from 'node:dns'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import { Readable } from 'node:stream'
import { publicOrigins } from './public-url'

/** What kind of place an address is. `blocked` is never called, whatever the scheme. */
export type Place = 'blocked' | 'loopback' | 'private' | 'public'

const v4 = (s: string): number[] | null => {
  const p = s.split('.')
  return p.length === 4 && p.every((x) => /^\d{1,3}$/.test(x) && Number(x) < 256) ? p.map(Number) : null
}

/** The IPv6 address as eight 16-bit groups, or null when it is not one. */
function groups6(raw: string): number[] | null {
  let ip = raw.toLowerCase().replace(/%.*$/, '')
  if (!net.isIPv6(ip)) return null
  // A tail written as an IPv4 address (::ffff:1.2.3.4) is two groups.
  const tail = /(\d+\.\d+\.\d+\.\d+)$/.exec(ip)
  if (tail) {
    const q = v4(tail[1])
    if (!q) return null
    ip = ip.replace(tail[1], `${((q[0] << 8) | q[1]).toString(16)}:${((q[2] << 8) | q[3]).toString(16)}`)
  }
  const [head, rest] = ip.split('::')
  const a = head ? head.split(':') : []
  const b = rest === undefined ? [] : rest ? rest.split(':') : []
  const fill = rest === undefined ? 0 : 8 - a.length - b.length
  const all = [...a, ...Array(Math.max(fill, 0)).fill('0'), ...b].map((x) => parseInt(x, 16))
  return all.length === 8 && all.every((n) => Number.isInteger(n)) ? all : null
}

/**
 * The IPv4 address an IPv6 one stands for, or null: mapped (::ffff:a.b.c.d), translated (::ffff:0:a.b.c.d), compatible
 * (::a.b.c.d), NAT64 (64:ff9b::a.b.c.d) and 6to4 (2002:ab:cd::). It leads to the same machine, so it is judged as that one.
 */
function v4Inside(g: number[]): string | null {
  const zero = (from: number, to: number) => g.slice(from, to).every((n) => n === 0)
  const at = (i: number) => `${g[i] >> 8}.${g[i] & 255}.${g[i + 1] >> 8}.${g[i + 1] & 255}`
  if (zero(0, 5) && (g[5] === 0xffff || g[5] === 0)) return at(6)
  if (zero(0, 4) && g[4] === 0xffff && g[5] === 0) return at(6)
  if (g[0] === 0x64 && g[1] === 0xff9b && zero(2, 6)) return at(6)
  if (g[0] === 0x2002) return at(1)
  return null
}

/** Cloud metadata services and the link-local range are never reachable: they hand out the machine's own credentials. */
export function placeOf(address: string): Place {
  const a = v4(address)
  if (a) {
    const [x, y] = a
    // "This network", multicast, reserved and broadcast: no service answers there.
    if (x === 0 || x >= 224) return 'blocked'
    if (x === 169 && y === 254) return 'blocked'
    // Alibaba Cloud's metadata address sits in the shared address range.
    if (x === 100 && y === 100 && a[2] === 100 && a[3] === 200) return 'blocked'
    if (x === 127) return 'loopback'
    if (x === 10 || (x === 172 && y >= 16 && y <= 31) || (x === 192 && y === 168)) return 'private'
    // The shared address range (carrier-grade NAT), used by Tailscale and the like: a private network.
    if (x === 100 && y >= 64 && y <= 127) return 'private'
    return 'public'
  }
  const g = groups6(address)
  if (!g) return 'blocked'
  if (g.every((n) => n === 0)) return 'blocked'
  if (g.slice(0, 7).every((n) => n === 0) && g[7] === 1) return 'loopback'
  const inside = v4Inside(g)
  if (inside) return placeOf(inside)
  // fe80::/10 is link-local; AWS's IPv6 metadata address is fd00:ec2::254.
  if ((g[0] & 0xffc0) === 0xfe80) return 'blocked'
  if (g[0] === 0xfd00 && g[1] === 0x0ec2) return 'blocked'
  // Multicast, and two ways of hiding an IPv4 address that no home or cloud network uses: Teredo and a network's own NAT64.
  if ((g[0] & 0xff00) === 0xff00 || (g[0] === 0x2001 && g[1] === 0) || (g[0] === 0x64 && g[1] === 0xff9b && g[2] === 1)) return 'blocked'
  // fc00::/7, and its old form fec0::/10.
  if ((g[0] & 0xfe00) === 0xfc00 || (g[0] & 0xffc0) === 0xfec0) return 'private'
  return 'public'
}

/** Names that lead to a cloud's metadata service. */
export const METADATA_NAMES = new Set(['metadata.google.internal', 'metadata', 'instance-data', 'instance-data.ec2.internal'])
export const unbracket = (h: string) => h.replace(/^\[|\]$/g, '')

/** A host the person typed that is plainly this machine or a home network, before any lookup. */
export const looksLocal = (host: string) => {
  const h = unbracket(host.toLowerCase())
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.lan')) return true
  if (net.isIP(h)) { const p = placeOf(h); return p === 'loopback' || p === 'private' }
  return false
}

/** The port this app itself listens on, and the names it is reached by: a provider must never be the app. */
export function isSelf(url: URL, address?: string) {
  const own = String(process.env.PORT || 3417)
  const port = url.port || (url.protocol === 'https:' ? '443' : '80')
  const host = unbracket(url.hostname.toLowerCase())
  const named = publicOrigins().some((o) => { try { return new URL(o).hostname.toLowerCase() === host && (new URL(o).port || (o.startsWith('https') ? '443' : '80')) === port } catch { return false } })
  if (named) return true
  const here = address ? placeOf(address) === 'loopback' : looksLocal(host) && (host === 'localhost' || host.endsWith('.localhost') || net.isIP(host) !== 0)
  return here && port === own
}

export class Refused extends Error {}

/**
 * A service of the owner's own, on the internet or at home (this computer, the home network, a container beside the app): any
 * address but the ones that hand out the machine's credentials, and the app itself.
 */
export const ownService = (url: URL) => (address: string) => placeOf(address) !== 'blocked' && !isSelf(url, address)

/** Resolves a name as Node does, and keeps only the addresses that are allowed. */
export function guardedLookup(allow: (address: string) => boolean): net.LookupFunction {
  return (hostname, options, callback) => {
    dns.lookup(hostname, { all: true, verbatim: true }, (err, found) => {
      if (err) return (callback as (e: Error | null) => void)(err)
      const okay = found.filter((f) => allow(f.address))
      if (!okay.length) return (callback as (e: Error | null) => void)(new Refused('address refused'))
      if ((options as { all?: boolean }).all) return (callback as (e: Error | null, a: dns.LookupAddress[]) => void)(null, okay)
      ;(callback as (e: Error | null, a: string, f: number) => void)(null, okay[0].address, okay[0].family)
    })
  }
}

/** A host as written, before anything is sent: nothing is looked up for a number, so it is judged here. */
export function assertHost(host: string, allow: (address: string) => boolean) {
  const h = unbracket(host.toLowerCase())
  if (!h || METADATA_NAMES.has(h) || (net.isIP(h) && !allow(h))) throw new Refused('address refused')
}

const MAX_BODY = 16 * 1024 * 1024

/** One request to an allowed address, answered as `fetch` answers. No redirect is followed: a 3xx comes back as it is, with no body. */
export async function callOut(target: URL, init: RequestInit, allow: (address: string) => boolean): Promise<Response> {
  if (target.protocol !== 'https:' && target.protocol !== 'http:') throw new Refused('address refused')
  assertHost(target.hostname, allow)
  const headers: Record<string, string> = {}
  new Headers(init.headers).forEach((v, k) => { headers[k] = v })
  let body: Buffer | undefined
  if (init.body != null) {
    // Any body `fetch` takes, a form with files included, is written out the way `fetch` would.
    const packed = new Response(init.body)
    body = Buffer.from(await packed.arrayBuffer())
    const type = packed.headers.get('content-type')
    if (type && !headers['content-type']) headers['content-type'] = type
    headers['content-length'] = String(body.length)
  }
  const signal = init.signal ?? undefined
  return new Promise<Response>((resolve, reject) => {
    const mod = target.protocol === 'http:' ? http : https
    const req = mod.request(target, { method: init.method ?? 'GET', headers, lookup: guardedLookup(allow) }, (res) => {
      const status = res.statusCode ?? 502
      if (status >= 300 && status < 400) {
        res.resume()
        return resolve(new Response(null, { status }))
      }
      let seen = 0
      res.on('data', (c: Buffer) => { seen += c.length; if (seen > MAX_BODY) res.destroy(new Error('answer too large')) })
      const out = new Headers()
      for (const [k, v] of Object.entries(res.headers)) if (v !== undefined) out.set(k, Array.isArray(v) ? v.join(', ') : v)
      resolve(new Response(status === 204 || status === 205 ? null : (Readable.toWeb(res) as ReadableStream), { status, headers: out }))
    })
    req.on('error', reject)
    if (signal) {
      if (signal.aborted) req.destroy(signal.reason)
      else signal.addEventListener('abort', () => req.destroy(signal.reason as Error), { once: true })
    }
    req.end(body)
  })
}

/** A connection to an allowed address for a protocol other than http (mail). */
export function connectOut(host: string, port: number, allow: (address: string) => boolean, timeout: number): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    assertHost(host, allow)
    const socket = net.connect({ host: unbracket(host), port, lookup: guardedLookup(allow) })
    socket.setTimeout(timeout, () => socket.destroy(Object.assign(new Error('no answer in time'), { code: 'ETIMEDOUT' })))
    socket.once('error', reject)
    socket.once('connect', () => { socket.setTimeout(0); socket.off('error', reject); resolve(socket) })
  })
}
