// What is kept with the people: pages, photos and places.
import { z } from 'zod'
import { blocksToMarkdown } from '../../markdown'
import { listAllMedia, listPersonMedia } from '../media'
import { listPages, readPage } from '../pages'
import { listPlaces } from '../places'
import { type ReadTool } from './types'
import { id, pageMeta, photo, text } from './shapes'

export const CONTENT: Record<string, ReadTool> = {
  list_pages: {
    access: 'tree.read', description: 'The pages about a person, without their text.',
    input: z.object({ personId: z.string() }),
    run: (a, x) => listPages(a, x.personId),
  },
  get_page: {
    access: 'tree.read', description: 'A page as Markdown. Use raw for exact BlockNote JSON before editing, especially tables, codeBlock and toggleListItem.',
    input: z.object({ id: z.string(), raw: z.boolean().default(false) }),
    run: (a, x) => {
      const { content, pictures: _pictures, ...meta } = readPage(a, x.id)
      const blocks = JSON.parse(content)
      const titles = new Map(listPages(a, meta.personId).map((p) => [p.id, p.title]))
      return { ...meta, markdown: blocksToMarkdown(blocks, '', (id) => titles.get(id)), ...(x.raw ? { content: blocks } : {}) }
    },
  },
  list_photos: {
    access: 'archive.survey', description: "Photos with their tags: of one person, or all of them. Fetch a file from /api/v1/media/ID/file with the same token.",
    input: z.object({ personId: z.string().optional() }),
    run: (a, x) => (x.personId ? listPersonMedia(a, x.personId) : listAllMedia(a)),
  },
  list_places: {
    access: 'tree.read', description: 'Places in the archive, with what each was part of, other and old names, and coordinates. Add a missing one with create_place.',
    input: z.object({}),
    run: (a) => listPlaces(a),
  },
}

export const answers: Record<string, z.ZodType> = {
  list_pages: z.array(pageMeta),
  get_page: pageMeta.extend({ markdown: text, content: z.array(z.unknown()).optional() }),
  list_photos: z.array(photo),
  list_places: z.array(z.object({ id, name: text, kind: text, parentId: id.nullable(), otherNames: z.array(z.object({ name: text, years: text })), lat: z.number().nullable(), lon: z.number().nullable(), note: text })),
}
