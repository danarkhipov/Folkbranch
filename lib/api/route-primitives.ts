import type { z } from 'zod'
import { type Action, isRead, may, requireAccess, ruleOf } from '../access/policy'
import { OpError } from '../op-error'
import type { Actor } from '../ops/core'
import type { Lang } from '../types'

// Route handlers validate their own JSON body; retain the existing handler contract.
// `lang` is the language the person at the page reads; a program with a key has none.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Ctx = { actor: Actor; params: Record<string, string>; req: Request; query: URLSearchParams; body: () => Promise<any>; lang?: Lang }
export type Handler = (c: Ctx) => unknown | Promise<unknown>
/** `access`: the line of lib/access/policy.ts that says who this route answers. A route without one does not compile. */
export interface Route { method: string; path: string; access: Action; handler: Handler; summary: string; op?: string; bodySchema?: z.ZodType; versionHeader?: boolean; conditional?: boolean }
export const route = (method: string, path: string, access: Action, summary: string, handler: Handler): Route => ({ method, path, access, summary, handler })

/** A program changes data only through an operation, whose review queue it meets there. Any other route that writes is for the app's own pages. */
export const forPrograms = (r: Route) => ruleOf(r.access).doors.includes('token') && (!!r.op || isRead(r.access))

/** Refuses whoever this route is not for. What they may see in its answer is decided further in. */
export function admit(actor: Actor, r: Route) {
  if (actor.guest && !may(actor, r.access)) throw new OpError(403, 'not available with a link')
  if (actor.tokenId && !forPrograms(r)) throw new OpError(403, 'not available to tokens')
  requireAccess(actor, r.access)
}

export function match(routes: Route[], method: string, path: string[]) {
  for (const r of routes) {
    if (r.method !== method) continue
    const parts = r.path.split('/')
    if (parts.length !== path.length) continue
    const params: Record<string, string> = {}
    if (parts.every((p, i) => (p[0] === ':' ? ((params[p.slice(1)] = path[i]), true) : p === path[i]))) return { route: r, params }
  }
  return null
}
