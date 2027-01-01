import { z } from 'zod'
import { withVersions, checkNewPerson, checkPatch, createPageInput, createPersonInput, isAgent, personFor, pageContent, updatePageInput, updatePersonInput } from './op-defs'
import { type Actor, OpError, requireAccess } from './core'
import { checkFields } from './check-fields'
import { cleanText } from './clean-text'
import { getContacts, saveContacts } from './contacts'
import { updateSeenLink } from './relation-write'
import { photoFields, updateMedia } from './media-metadata'
import * as pages from './pages'
import * as people from './people'

/** Shared write definitions for the regular dispatcher and the browser preview.
 *
 * Dispatch-specific behavior (cleaning, proposal temp-id resolution, queueing and
 * history/place wrappers) stays with each caller. In particular, prepare still
 * runs before a proposal is queued, so its captured page snapshot is stable.
 */
export const createPersonWrite = {
  input: createPersonInput,
  prepare: (actor: Actor, args: z.infer<typeof createPersonInput>) => checkNewPerson(actor, args) as typeof args,
  apply: (actor: Actor, args: z.infer<typeof createPersonInput>) => people.createPerson(
    actor,
    args.person as Parameters<typeof people.createPerson>[1],
    args.relation as Parameters<typeof people.createPerson>[2],
  ),
}

export const updatePersonWrite = {
  input: updatePersonInput,
  prepare: (actor: Actor, args: z.infer<typeof updatePersonInput>) => {
    checkPatch(actor, args.id, args.patch as Record<string, unknown>)
    return args
  },
  apply: (actor: Actor, args: z.infer<typeof updatePersonInput>) =>
    people.updatePerson(actor, args.id, isAgent(actor) ? withVersions(personFor(actor, args.id), args.patch as Record<string, unknown>) : args.patch, args.seen),
}

export const deletePersonWrite = {
  input: z.object({ id: z.string() }),
  apply: (actor: Actor, args: { id: string }) => people.deletePerson(actor, args.id),
}

export const createPageWrite = {
  input: createPageInput,
  prepare: (actor: Actor, args: z.infer<typeof createPageInput>) => pageContent(actor, args) as Omit<typeof args, 'markdown'>,
  apply: (actor: Actor, args: z.infer<typeof createPageInput>) =>
    pages.createPage(actor, { personId: args.personId, title: args.title, parentPageId: args.parentPageId, icon: args.icon, content: args.content }),
}

export const updatePageWrite = {
  input: updatePageInput,
  prepare: (actor: Actor, args: z.infer<typeof updatePageInput>) => pageContent(actor, args) as Omit<typeof args, 'markdown'>,
  apply: (actor: Actor, { id, ...patch }: z.infer<typeof updatePageInput>) =>
    pages.updatePage(actor, id, patch),
}

export const deletePageWrite = {
  input: z.object({ id: z.string() }),
  // A queued deletion keeps the page and subtree as they were seen. Temp ids are
  // left alone because a preceding create in the same proposal has not applied.
  prepare: (_actor: Actor, args: { id: string }) => (args.id.startsWith('tmp_') ? args : { ...args, ...pages.snapshot(args.id) }),
  apply: (actor: Actor, args: { id: string; pageIds?: string[]; pageUpdatedAt?: number }) =>
    pages.deletePage(actor, args.id, args.pageIds, args.pageUpdatedAt),
}

export function queuedFields(actor: Actor, name: string, raw: Record<string, unknown>) {
  const p = cleanText(raw)
  const id = z.string().min(1).parse(p.id)
  if (name === 'media.update') return updateMedia(actor, id, photoFields.strict().parse(p.patch), p.seen)
  if (name === 'contact.update') {
    const current = getContacts(actor, id)
    const patch = z.object({ phone: z.string(), email: z.string(), address: z.string(), note: z.string() }).partial().strict().parse(p.patch)
    checkFields({ ...current }, patch, p.seen)
    // Private details must never be echoed in receipts or sent through an agent operation.
    saveContacts(actor, id, { ...current, ...patch })
    return
  }
  if (name === 'page.meta') {
    requireAccess(actor, 'page.edit')
    const current = pages.getPage(actor, id)
    const patch = z.object({ title: z.string(), icon: z.string(), parentPageId: z.string().nullable(), position: z.number() }).partial().strict().parse(p.patch)
    checkFields({ ...current }, patch, p.seen)
    const result = pages.updatePage(actor, id, { ...patch, baseUpdatedAt: current.updatedAt })
    return { ...result, previous: current.updatedAt, ...(patch.title === undefined ? {} : { previousTitle: current.title }) }
  }
  if (name !== 'relation.update') throw new OpError(400, 'unknown change')
  requireAccess(actor, 'relation.edit')
  return updateSeenLink(actor, p)
}
