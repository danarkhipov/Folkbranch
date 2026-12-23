import type { z } from 'zod'
import type { Actor } from '../ops/core'

// Route handlers validate their own JSON body; retain the existing handler contract.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Ctx = { actor: Actor; params: Record<string, string>; req: Request; query: URLSearchParams; body: () => Promise<any> }
export type Handler = (c: Ctx) => unknown | Promise<unknown>
export interface Route { method: string; path: string; handler: Handler; summary: string; op?: string; bodySchema?: z.ZodType; versionHeader?: boolean; conditional?: boolean; human?: boolean; guest?: boolean }
export const get = (path: string, summary: string, handler: Handler): Route => ({ method: 'GET', path, summary, handler })
export const human = (method: string, path: string, summary: string, handler: Handler): Route => ({ method, path, summary, handler, human: true })
export const open = (path: string, summary: string, handler: Handler): Route => ({ ...get(path, summary, handler), guest: true })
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
