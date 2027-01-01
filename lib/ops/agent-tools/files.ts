// Pictures and files put before a model: from the archive, and those given in the conversation.
import { z } from 'zod'
import { type Actor, OpError } from '../core'
import { attachmentBytes, findAttachment, readAttachmentText } from '../../agent/attachments'
import { importGedcom } from '../gedcom'
import { getMedia, pictureCopy, readMediaFile, updateMedia, uploadMedia } from '../media'
import { visiblePerson, personNameOf } from './people-shown'
import { type ToolDef } from './types'
import { id, importCount, text } from './shapes'

/** Only these reach a model as files; anything else it would get as unreadable bytes. */
const MODEL_FILE = 1568
const isPdf = (m: { mime: string; originalName: string }) => m.mime === 'application/pdf' || /\.pdf$/i.test(m.originalName)

/** A photo or scan from the archive, put in front of the model so it can read it. */
export const VIEW_PHOTO: Omit<ToolDef, 'output'> = {
  name: 'view_photo', access: 'photo.look',
  description: 'Look at a photo or a scanned document already in the archive (a picture or a PDF), by its id from list_photos. Read what is written, word for word, and say what you could not read. Propose what it shows with add_source, add_version or a page, never as certain when the reading is not.',
  input: z.object({ id: z.string() }),
  describe: (a, x) => { const m = getMedia(a, x.id); return [m.originalName, m.caption].filter(Boolean).join(', ') },
  run: (a, x) => {
    const m = getMedia(a, x.id)
    if (m.kind !== 'image' && !isPdf(m)) throw new OpError(400, 'only a picture or a PDF can be looked at')
    return { id: m.id, name: m.originalName, caption: m.caption, date: m.date, place: m.place }
  },
  shown: async (a, out) => {
    const m = getMedia(a, out.id)
    if (isPdf(m)) return { file: (await readMediaFile(a, m.id, 'orig')).data, mediaType: 'application/pdf', name: m.originalName }
    return { file: await pictureCopy(a, m.id, MODEL_FILE), mediaType: 'image/jpeg', name: m.originalName }
  },
}

/** Files given to the assistant in the conversation. They belong to the person talking to it. */
export const ATTACHMENT_TOOLS: Omit<ToolDef, 'output'>[] = [
  { name: 'read_attachment', access: 'assistant.use', description: 'More of a long text file the person attached.', input: z.object({ id: z.string(), offset: z.number().int().min(0).default(0) }),
    run: async (a, x) => readAttachmentText(a, (await findAttachment(a, x.id)).id, x.offset) },
  { name: 'save_attachment', access: 'attachment.save', description: "Keep a file the person attached in the archive, as a photo or document, optionally on a person's card. The result has an id for set_avatar, tag_photo or a page.",
    input: z.object({ id: z.string(), personId: z.string().nullish(), caption: z.string().max(500).optional(), date: z.string().max(60).optional(), place: z.string().max(120).optional() }),
    describe: (a, x) => [x.caption, x.personId && personNameOf(a, x.personId)].filter(Boolean).join(', '),
    run: async (a, x) => {
      if (x.personId) visiblePerson(a, x.personId)
      const att = await findAttachment(a, x.id)
      const m = await uploadMedia(a, await attachmentBytes(a, att.id), att.name, x.personId)
      if (x.caption || x.date || x.place) updateMedia(a, m.id, { caption: x.caption, date: x.date, place: x.place })
      return { id: m.id, kind: m.kind, name: m.originalName }
    } },
  { name: 'import_gedcom_attachment', access: 'attachment.import', description: 'Add everyone from a GEDCOM file the person attached. Look at it first with its text in the conversation.', input: z.object({ id: z.string() }),
    run: async (a, x) => importGedcom(a, await fullText(a, (await findAttachment(a, x.id)).id)) },
]

async function fullText(a: Actor, id: string) {
  let text = '', offset = 0
  for (;;) {
    const page = await readAttachmentText(a, id, offset)
    text += page.text
    if (!page.more) return text
    offset += page.text.length
  }
}

export const answers: Record<string, z.ZodType> = {
  view_photo: z.object({ id, name: text, caption: text, date: text, place: text }),
  read_attachment: z.object({ text, total: z.number(), more: z.boolean() }),
  save_attachment: z.object({ id, kind: text, name: text }),
  import_gedcom_attachment: importCount,
}
