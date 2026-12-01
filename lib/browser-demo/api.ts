import { z } from 'zod'
import { LANGS } from '../chronicle'
import { OpError } from '../op-error'
import * as chronicle from '../ops/chronicle'
import { withHistoryScope, type Actor } from '../ops/core'
import { undoOperation } from '../ops/undo-operation'
import { createPerson, deletePerson, getGraph, updatePerson } from '../ops/people'
import { listPlaces } from '../ops/places'
import { listHistory } from '../ops/history'
import { checkNewPerson, checkPatch, createPersonInput, updatePersonInput, createPageInput, updatePageInput, movePageInput, pageContent } from '../ops/op-defs'
import * as pages from '../ops/pages'
import { cleanText } from '../ops/clean-text'
import { withPlaces } from '../ops/place-warnings'

/** Only explicit local routes are allowed. Unsupported actions never reach the server. */
export async function demoApi(actor: Actor, method: string, path: string, body: unknown) {
  const url = new URL(path, 'https://demo.invalid/')
  if (url.origin !== 'https://demo.invalid') throw new OpError(400, 'Invalid local path')
  const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent)
  const key = `${method} ${parts.join('/')}`
  if (key === 'GET graph') return getGraph(actor)
  if (key === 'POST persons') {
    const parsed = cleanText(createPersonInput.parse(body))
    checkNewPerson(actor, parsed)
    return withPlaces(parsed, createPerson(actor, parsed.person, parsed.relation))
  }
  if (parts.length === 2 && parts[0] === 'persons' && method === 'PATCH') {
    const { seen, ...patch } = z.record(z.string(), z.unknown()).parse(body)
    const args = cleanText(updatePersonInput.parse({ id: parts[1], patch, seen }))
    checkPatch(actor, args.id, args.patch)
    return withPlaces(args, updatePerson(actor, args.id, args.patch, args.seen))
  }
  if (parts.length === 2 && parts[0] === 'persons' && method === 'DELETE') return deletePerson(actor, parts[1])
  if (method === 'GET' && parts.length === 3 && parts[0] === 'persons' && parts[2] === 'pages') return pages.listPages(actor, parts[1])
  if (key === 'POST pages') {
    const args = cleanText(createPageInput.parse(body))
    const prepared = pageContent(actor, args)
    return withPlaces(prepared, pages.createPage(actor, { ...args, content: prepared.content }))
  }
  if (parts[0] === 'pages' && parts.length === 2) {
    const id = parts[1]
    if (method === 'GET') return pages.getPage(actor, id)
    if (method === 'PATCH') {
      const args = cleanText(updatePageInput.parse({ ...z.record(z.string(), z.unknown()).parse(body), id }))
      const { id: pageId, ...patch } = args
      const prepared = pageContent(actor, patch)
      return withPlaces({ id: pageId, ...prepared }, pages.updatePage(actor, pageId, prepared))
    }
    if (method === 'DELETE') {
      const saved = pages.snapshot(id)
      return pages.deletePage(actor, id, saved.pageIds, saved.pageUpdatedAt)
    }
  }
  if (parts[0] === 'pages' && parts.length === 3 && parts[2] === 'move' && method === 'POST') {
    const args = cleanText(movePageInput.parse({ ...z.record(z.string(), z.unknown()).parse(body), id: parts[1] }))
    const { id, ...patch } = args
    return pages.updatePage(actor, id, patch)
  }
  if (key === 'GET places') return listPlaces(actor)
  if (key === 'GET history') return listHistory(actor, Math.min(Number(url.searchParams.get('limit')) || 100, 500))
  if (method === 'GET' && parts.length === 3 && parts[0] === 'persons' && parts[2] === 'history') return listHistory(actor, 100, parts[1])
  if (key === 'GET chronicle/switches') return chronicle.getSwitches(actor)
  if (key === 'GET chronicle') {
    const language = (name: string) => LANGS.find((lang) => lang === url.searchParams.get(name)) ?? ''
    return chronicle.listChronicle(actor, url.searchParams.get('display') === '1' ? { lang: language('lang'), archiveLang: language('archiveLang') } : undefined)
  }
  if (key === 'PUT chronicle') return chronicle.setSwitches(actor, body)
  if (parts.length === 3 && parts[0] === 'chronicle' && parts[2] === 'shape' && method === 'GET') return chronicle.shapeFor(actor, parts[1])
  if (parts.length === 3 && parts[0] === 'chronicle' && parts[2] === 'edit') {
    if (method === 'GET') return chronicle.entryForEditing(actor, parts[1])
    if (method === 'PUT') {
      const { result, historyId } = await withHistoryScope(() => chronicle.putEntry(actor, parts[1], body, null))
      return { ...result, historyId }
    }
    if (method === 'PATCH') {
      const { result, historyId } = await withHistoryScope(() => chronicle.editEntry(actor, parts[1], body))
      return { ...result, historyId }
    }
    if (method === 'DELETE') {
      chronicle.entryForEditing(actor, parts[1])
      const { seen } = z.object({ seen: z.number() }).strict().parse(body)
      const { historyId } = await withHistoryScope(() => chronicle.deleteEntry(actor, parts[1], seen))
      return { historyId }
    }
  }
  if (parts.length === 3 && parts[0] === 'history' && parts[2] === 'undo' && method === 'POST') {
    return undoOperation(actor, parts[1])
  }
  throw new OpError(404, 'This action is not available in the browser demo yet')
}
