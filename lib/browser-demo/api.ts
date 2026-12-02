import { z } from 'zod'
import { LANGS } from '../chronicle'
import { OpError } from '../op-error'
import * as chronicle from '../ops/chronicle'
import { withHistoryScope, type Actor } from '../ops/core'
import { undoOperation } from '../ops/undo-operation'
import { getGraph } from '../ops/people'
import { listPlaces } from '../ops/places'
import { listHistory } from '../ops/history'
import { movePageInput } from '../ops/op-defs'
import * as pages from '../ops/pages'
import { cleanText } from '../ops/clean-text'
import { withPlaces } from '../ops/place-warnings'
import { createPageWrite, createPersonWrite, deletePageWrite, deletePersonWrite, updatePageWrite, updatePersonWrite } from '../ops/person-page-writes'
import { addRelationWrite, removeRelationWrite, setParentsWrite, updateRelationWrite } from '../ops/relation-write'
import { getMedia, listPersonMedia } from '../ops/media-read'
import * as stories from '../ops/story-content'
import * as views from '../ops/views'
import { findGaps } from '../ops/gaps'
import { dismissDuplicate, duplicateCandidates } from '../ops/merge-people'
import { searchPeople } from '../ops/people-search'

/** Only explicit local routes are allowed. Unsupported actions never reach the server. */
export async function demoApi(actor: Actor, method: string, path: string, body: unknown) {
  const url = new URL(path, 'https://demo.invalid/')
  if (url.origin !== 'https://demo.invalid') throw new OpError(400, 'Invalid local path')
  const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent)
  const key = `${method} ${parts.join('/')}`
  if (key === 'GET graph') return getGraph(actor)
  if (key === 'GET search') return searchPeople(actor, (url.searchParams.get('q') ?? '').slice(0, 200))
  if (key === 'GET gaps') return findGaps(actor, { limit: 200 }).map(({ person, ...rest }) => ({ id: person.id, ...rest }))
  if (key === 'GET duplicates') return duplicateCandidates(actor)
  if (key === 'POST duplicates/dismiss') {
    const { a, b } = z.object({ a: z.string(), b: z.string() }).parse(body)
    return dismissDuplicate(actor, a, b)
  }
  if (key === 'GET views') return views.listViews(actor)
  if (key === 'POST views') return views.createView(actor, body)
  if (parts[0] === 'views' && parts.length === 2 && method === 'DELETE') return views.deleteView(actor, parts[1])
  if (parts[0] === 'views' && parts.length === 3 && parts[2] === 'pin' && method === 'PUT') return views.setPin(actor, parts[1], body)
  if (parts[0] === 'views' && parts.length === 3 && parts[2] === 'pins' && method === 'DELETE') return views.clearPins(actor, parts[1])
  if (key === 'POST persons') {
    const parsed = cleanText(createPersonWrite.input.parse(body))
    const args = createPersonWrite.prepare(actor, parsed)
    return withPlaces(args, createPersonWrite.apply(actor, args))
  }
  if (parts.length === 2 && parts[0] === 'persons' && method === 'PATCH') {
    const { seen, ...patch } = z.record(z.string(), z.unknown()).parse(body)
    const parsed = cleanText(updatePersonWrite.input.parse({ id: parts[1], patch, seen }))
    const args = updatePersonWrite.prepare(actor, parsed)
    return withPlaces(args, updatePersonWrite.apply(actor, args))
  }
  if (parts.length === 2 && parts[0] === 'persons' && method === 'DELETE') {
    const args = deletePersonWrite.input.parse({ id: parts[1] })
    return deletePersonWrite.apply(actor, args)
  }
  if (method === 'GET' && parts.length === 3 && parts[0] === 'persons' && parts[2] === 'stories') return stories.listStories(actor, parts[1])
  if (key === 'POST stories') return stories.createTextStory(actor, body)
  if (parts.length === 2 && parts[0] === 'stories') {
    if (method === 'PATCH') return stories.updateStory(actor, parts[1], body)
    if (method === 'DELETE') return stories.deleteStory(actor, parts[1])
  }
  if (method === 'GET' && parts.length === 3 && parts[0] === 'persons' && parts[2] === 'media') return listPersonMedia(actor, parts[1])
  if (method === 'GET' && parts.length === 2 && parts[0] === 'media') return getMedia(actor, parts[1])
  if (key === 'POST relations') {
    const args = cleanText(addRelationWrite.input.parse(body))
    return addRelationWrite.apply(actor, args)
  }
  if (key === 'POST relations/set-parents') {
    const args = cleanText(setParentsWrite.input.parse(body))
    return setParentsWrite.apply(actor, args)
  }
  if (parts.length === 3 && parts[0] === 'relations' && method === 'PATCH') {
    const parsed = cleanText(updateRelationWrite.input.parse({ ...z.record(z.string(), z.unknown()).parse(body), type: parts[1], id: parts[2] }))
    const args = updateRelationWrite.prepare(actor, parsed)
    return updateRelationWrite.apply(actor, args)
  }
  if (parts.length === 3 && parts[0] === 'relations' && method === 'DELETE') {
    const args = removeRelationWrite.input.parse({ type: parts[1], id: parts[2] })
    return removeRelationWrite.apply(actor, args)
  }
  if (method === 'GET' && parts.length === 3 && parts[0] === 'persons' && parts[2] === 'pages') return pages.listPages(actor, parts[1])
  if (key === 'POST pages') {
    const parsed = cleanText(createPageWrite.input.parse(body))
    const args = createPageWrite.prepare(actor, parsed)
    return withPlaces(args, createPageWrite.apply(actor, args))
  }
  if (parts[0] === 'pages' && parts.length === 2) {
    const id = parts[1]
    if (method === 'GET') return pages.getPage(actor, id)
    if (method === 'PATCH') {
      const parsed = cleanText(updatePageWrite.input.parse({ ...z.record(z.string(), z.unknown()).parse(body), id }))
      const args = updatePageWrite.prepare(actor, parsed)
      return withPlaces(args, updatePageWrite.apply(actor, args))
    }
    if (method === 'DELETE') {
      const parsed = deletePageWrite.input.parse({ id })
      const args = deletePageWrite.prepare(actor, parsed)
      return deletePageWrite.apply(actor, args)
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
