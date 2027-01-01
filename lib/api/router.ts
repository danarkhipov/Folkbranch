// How the API is described: each route says who may call it and what it does.
import { z } from 'zod'
import { dispatch } from '@/lib/ops/proposals'
import { OPS } from '@/lib/ops/registry'
import { type Ctx, forPrograms, type Route } from './route-primitives'
export { match, route } from './route-primitives'
export type { Ctx, Handler, Route } from './route-primitives'

export const role = z.enum(['owner', 'editor', 'reader'])
/** A write through the operation registry, so a token's call lands in the review queue. */
export const op = (method: string, path: string, name: string, toArgs: (c: Ctx, body: any) => unknown = (_, b) => b): Route => ({
  method, path, op: name, access: OPS[name].access, summary: OPS[name].description,
  handler: async (c) => dispatch(c.actor, name, toArgs(c, method === 'DELETE' || path.endsWith('/undo') ? null : await c.body())),
})

export function openApi(routes: Route[]) {
  const paths: Record<string, Record<string, unknown>> = {}
  for (const r of routes) {
    if (!forPrograms(r)) continue
    const path = `/api/v1/${r.path.replace(/:(\w+)/g, '{$1}')}`
    const parameters = [...r.path.matchAll(/:(\w+)/g)].map((m) => ({ name: m[1], in: 'path', required: true, schema: { type: 'string' } }))
    if (r.versionHeader) parameters.push({ name: 'If-Match', in: 'header', required: false, schema: { type: 'string' } })
    if (r.conditional) parameters.push({ name: 'If-None-Match', in: 'header', required: false, schema: { type: 'string' } })
    const schema = r.op && r.method !== 'DELETE' ? z.toJSONSchema(r.bodySchema ?? OPS[r.op].input, { unrepresentable: 'any' }) : null
    ;(paths[path] ??= {})[r.method.toLowerCase()] = {
      summary: r.summary,
      ...(parameters.length ? { parameters } : {}),
      ...(schema ? { requestBody: { content: { 'application/json': { schema } } } } : {}),
      responses: { 200: { description: 'Done', ...(r.conditional ? { headers: { ETag: { description: 'Validator for the filtered response', schema: { type: 'string' } } } } : {}) }, ...(r.conditional ? { 304: { description: 'The filtered response is unchanged' } } : {}), ...(r.op ? { 202: { description: 'Queued for review: status pending_review, with a temporary id' } } : {}), 401: { description: 'No valid token' }, 403: { description: 'Not allowed' } },
    }
  }
  return {
    openapi: '3.1.0',
    info: { title: 'Folkbranch API', version: '1' },
    components: { securitySchemes: { token: { type: 'http', scheme: 'bearer' } } },
    security: [{ token: [] }],
    paths,
  }
}
