// Apply UI outbox actions inside the worker's database, never over HTTP.
import { z } from 'zod'
import { OpError } from '../op-error'
import { withHistoryScope, type Actor } from '../ops/core'
import { getGraph } from '../ops/people'
import * as pages from '../ops/pages'
import * as ties from '../ops/ties'
import * as views from '../ops/views'
import { queuedFields, updatePersonWrite, deletePersonWrite } from '../ops/person-page-writes'
import { cleanText } from '../ops/clean-text'

const input = z.object({ entity: z.string(), op: z.string(), payload: z.record(z.string(), z.unknown()) })
const idOf = (x: unknown) => z.string().min(1).parse(x)

export async function localSync(actor: Actor, raw: unknown) {
  const { entity, op, payload: p } = input.parse(raw)
  const kind = `${entity}.${op}`
  const seen = p.seen && typeof p.seen === 'object' ? p.seen as Record<string, unknown> : undefined
  if (kind === 'page.meta' || kind === 'relation.update' || kind === 'media.update' || kind === 'contact.update') return withHistoryScope(() => queuedFields(actor, kind, p))
  if (kind === 'view.pin') return { result: views.setPin(actor, idOf(p.viewId), { personId: p.personId, x: p.x ?? null }), historyId: null }
  if (kind === 'view.unpinAll') return { result: views.clearPins(actor, idOf(p.viewId)), historyId: null }
  if (kind === 'person.update') {
    const args = updatePersonWrite.prepare(actor, cleanText(updatePersonWrite.input.parse(p)))
    return withHistoryScope(() => updatePersonWrite.apply(actor, args))
  }
  if (kind === 'person.delete') {
    const id = idOf(p.id), graph = getGraph(actor), person = graph.persons.find(x => x.id === id)
    if (!person) return { result: { gone: true }, historyId: null }
    const links = graph.parentChild.filter(x => x.parentId === id || x.childId === id).length + graph.unions.filter(x => x.aId === id || x.bId === id).length + (graph.ties ?? []).filter(x => x.aId === id || x.bId === id).length
    if (p.force !== true && seen && ((typeof seen.updatedAt === 'number' && person.updatedAt !== seen.updatedAt) || (typeof seen.links === 'number' && links !== seen.links))) throw new OpError(409, 'the card or its links changed after you deleted it')
    return withHistoryScope(() => deletePersonWrite.apply(actor, { id }))
  }
  if (kind === 'page.delete') {
    const id = idOf(p.id), page = pages.getPage(actor, id)
    if (p.force !== true && seen && ((typeof seen.updatedAt === 'number' && page.updatedAt !== seen.updatedAt) || (Array.isArray(seen.ids) && pages.subtreeIds(id).some(x => !(seen.ids as unknown[]).includes(x))))) throw new OpError(409, 'the page or its contents changed after you deleted it')
    return withHistoryScope(() => pages.deletePage(actor, id))
  }
  if (kind === 'tie.add') return withHistoryScope(() => ties.addTie(actor, cleanText(p)))
  if (kind === 'tie.update') {
    const { id, ...patch } = p
    return withHistoryScope(() => ties.updateTie(actor, idOf(id), cleanText(patch)))
  }
  if (kind === 'tie.remove') {
    const id = idOf(p.id), current = getGraph(actor).ties?.find(x => x.id === id)
    if (!current) return { result: { gone: true }, historyId: null }
    const was = seen?.tie as Record<string, unknown> | undefined
    if (p.force !== true && was && ['aId','bId','kind','direction','note','from','to','source','certainty','visibility'].some(k => String((current as unknown as Record<string, unknown>)[k] ?? '') !== String(was[k] ?? ''))) throw new OpError(409, 'the relationship changed after you deleted it')
    return withHistoryScope(() => ties.removeTie(actor, id))
  }
  throw new OpError(404, 'This change is not available in the browser demo yet')
}
