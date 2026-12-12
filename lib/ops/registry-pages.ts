// Writes on pages, photos, stories and places. Split from registry.ts; the same rules apply.

import { z } from 'zod'

import { OpError } from './core'

import * as media from './media'
import * as pages from './pages'
import * as places from './places'
import * as stories from './stories'
import * as people from './people'

import { PLACE_KINDS } from '../places'
import { tell } from './settings'
import { box, blocks, markdown, type Def, def, isTemp, pageContent, pageName } from './op-defs'
/** What a place change says to the person accepting it. */
const placeDetails = (p: { kind?: string; otherNames?: { name: string; years?: string }[]; lat?: number | null; lon?: number | null; note?: string }) => [
  p.kind,
  p.otherNames?.length ? `${tell('Other and older names')}: ${p.otherNames.map((n) => (n.years ? `${n.name} (${n.years})` : n.name)).join(', ')}` : '',
  p.lat != null && p.lon != null ? `${p.lat}, ${p.lon}` : '',
  p.note,
].filter((x): x is string => !!x)

/** The archive's own words for a kind of place ("Город", "Деревня"), whichever language the model wrote it in: "town" must not become a second kind next to "Город". */
const KIND_WORDS: Record<string, string> = { village: 'Деревня', hamlet: 'Деревня', farm: 'Деревня', 'large village': 'Село', settlement: 'Посёлок', 'urban-type settlement': 'Посёлок', town: 'Город', city: 'Город', parish: 'Приход', volost: 'Волость', county: 'Уезд', uyezd: 'Уезд', governorate: 'Губерния', province: 'Губерния', gubernia: 'Губерния', district: 'Район', region: 'Область', oblast: 'Область', state: 'Область', country: 'Страна', nation: 'Страна' }
const placeKind = (raw: string) => { const k = raw.trim().toLowerCase().replace(/ё/g, 'е'); return PLACE_KINDS.find((w) => w.toLowerCase().replace(/ё/g, 'е') === k) ?? KIND_WORDS[k] ?? raw }

export const PAGES_OPS: Record<string, Def> = {
  create_page: def({
    risk: 'write',
    description: 'Create a page about a person (without parentPageId it goes inside their main page). Give the text as `markdown` (preferred) or BlockNote `content`.',
    input: z.object({ personId: z.string(), title: z.string().optional(), parentPageId: z.string().nullish(), icon: z.string().optional().describe('A Lucide icon name such as scroll-text; an emoji is turned into the nearest Lucide icon'), markdown: markdown.optional(), content: blocks.optional() }),
    refs: { personId: 'persons', parentPageId: 'pages' },
    creates: true,
    prepare: pageContent,
    apply: (a, x) => pages.createPage(a, { personId: x.personId, title: x.title, parentPageId: x.parentPageId, icon: x.icon, content: x.content }),
    describe: (x, c) => ({ text: `${c.name(x.personId)}: ${tell('New page')} «${x.title ?? ''}»` }),
  }),
  update_page: def({
    risk: 'write',
    description: 'Change the title, icon or text of a page. New text replaces the old one entirely. Pass baseUpdatedAt from get_page to be refused if somebody changed the page meanwhile.',
    input: z.object({ id: z.string(), title: z.string().optional(), icon: z.string().optional().describe('A Lucide icon name such as scroll-text; an emoji is turned into the nearest Lucide icon'), markdown: markdown.optional(), content: blocks.optional(), baseUpdatedAt: z.number().optional(), intentional: z.boolean().optional(), separate: z.boolean().optional() }),
    refs: { id: 'pages' },
    prepare: pageContent,
    apply: (a, { id, ...patch }) => pages.updatePage(a, id, patch),
    describe: (x, c) => ({ text: `${tell('Page')}: ${pageName(x.id, c)}`, details: [x.title !== undefined && `${tell('Title_name')}: ${x.title}`, x.content && `${x.content.length} ${tell('blocks')}`].filter(Boolean) as string[] }),
  }),
  move_page: def({
    risk: 'write',
    description: 'Put a page under another page. Every page lives inside the main (first) page of the person: null means directly inside it.',
    input: z.object({ id: z.string(), parentPageId: z.string().nullable().optional(), position: z.number().optional() }),
    refs: { id: 'pages', parentPageId: 'pages' },
    apply: (a, { id, ...patch }) => pages.updatePage(a, id, patch),
    describe: (x, c) => ({ text: `${tell('Page')}: ${pageName(x.id, c)}` }),
  }),
  duplicate_page: def({
    risk: 'write',
    description: 'Copy a page with the pages inside it, next to it, as one change. Without a title the copy keeps the title.',
    input: z.object({ id: z.string(), title: z.string().max(300).optional() }),
    refs: { id: 'pages' },
    creates: true,
    apply: (a, x) => pages.duplicatePage(a, x.id, x.title),
    describe: (x, c) => ({ text: `${tell('Page')}: ${pageName(x.id, c)}`, details: [tell('Duplicate'), x.title && `${tell('Title_name')}: ${x.title}`].filter(Boolean) }),
  }),
  delete_page: def({
    risk: 'danger',
    description: 'Delete a page with its subpages. Can be undone.',
    input: z.object({ id: z.string(), ifBlank: z.boolean().optional() }),
    refs: { id: 'pages' },
    // A draft keeps the page as it was seen, so accepting it later neither sweeps up pages written
    // under it meanwhile nor deletes a page that was changed since.
    prepare: (_a, x) => (x.id.startsWith('tmp_') ? x : { ...x, ...pages.snapshot(x.id) }),
    apply: (a, x) => pages.deletePage(a, x.id, x.pageIds, x.pageUpdatedAt, x.ifBlank),
    describe: (x, c) => ({ text: `${tell('Delete')}: ${pageName(x.id, c)}` }),
  }),
  upload_photo: def({
    risk: 'write',
    description: 'Add a photo or file, by link or as base64, optionally tagged with a person.',
    input: z.object({ url: z.string().url().optional(), base64: z.string().optional(), filename: z.string().optional(), personId: z.string().nullish() }).refine((x) => !!x.url !== !!x.base64, 'give either url or base64'),
    refs: { personId: 'persons' },
    creates: true,
    prepare: async (a, x) => {
      const got = x.url ? await media.fetchRemote(x.url) : { buf: Buffer.from(x.base64, 'base64'), name: x.filename ?? 'photo' }
      return { row: await media.storeUpload(got.buf, x.filename ?? got.name, a.userId), personId: x.personId ?? null }
    },
    apply: (a, x) => media.commitUpload(a, x.row, x.personId),
    describe: (x, c) => ({ text: `${tell('Upload photo')}: ${x.row.originalName}`, details: x.personId ? [c.name(x.personId)] : [] }),
  }),
  create_story: def({
    internal: true,
    risk: 'write',
    description: "A reader's story, waiting for review.",
    input: z.object({}).passthrough(),
    creates: true,
    apply: (a, x) => stories.createStory(a, x),
    describe: (x, c) => ({
      text: `${x.about.map((id: string) => c.name(id)).join(', ')}: ${tell('Story')}${x.title ? ` «${x.title}»` : ''}`,
      details: [x.tellerId ? `${tell('As told by')}: ${c.name(x.tellerId)}` : x.tellerName && `${tell('As told by')}: ${x.tellerName}`, x.toldOn, x.audio && tell('With a voice recording'), x.body].filter(Boolean),
    }),
  }),
  update_photo: def({
    risk: 'write',
    description: 'Change the caption, date or place of a photo.',
    input: z.object({ id: z.string(), caption: z.string().optional(), date: z.string().optional(), place: z.string().optional() }),
    refs: { id: 'media' },
    apply: (a, { id, ...patch }) => media.updateMedia(a, id, patch),
    describe: (x) => ({ text: `${tell('Caption')}: ${x.caption ?? ''}`, details: [x.date, x.place].filter(Boolean) }),
  }),
  delete_photo: def({
    risk: 'danger',
    description: 'Delete a photo. Can be undone.',
    input: z.object({ id: z.string() }),
    refs: { id: 'media' },
    apply: (a, x) => media.deleteMedia(a, x.id),
    describe: (x) => ({ text: `${tell('Delete')}: ${tell('Photos_short')} ${x.id}` }),
  }),
  tag_photo: def({
    risk: 'write',
    description: 'Mark someone on a photo: personId for a person in the archive, or label alone for anyone else. Never create a person just to name them on a photo. The box is in fractions of the photo size; without a box the person is simply linked.',
    input: z.object({ mediaId: z.string(), personId: z.string().nullish(), label: z.string().max(200).nullish(), box: box.nullish() }).refine((x) => x.personId || x.label?.trim(), 'personId or label is required'),
    refs: { mediaId: 'media', personId: 'persons' },
    apply: (a, x) => media.addTag(a, x.mediaId, x, x.box ?? null),
    describe: (x, c) => ({ text: `${tell('Photos_short')}: ${x.personId ? c.name(x.personId) : x.label}` }),
  }),
  untag_photo: def({
    risk: 'danger',
    description: 'Remove a person mark from a photo. Tag ids come from list_photos.',
    input: z.object({ id: z.string() }),
    refs: { id: 'mediaTags' },
    apply: (a, x) => media.removeTag(a, x.id),
    describe: () => ({ text: `${tell('Delete')}: ${tell('Photos_short')}` }),
  }),
  set_avatar: def({
    risk: 'write',
    description: "Use a photo, or a part of it, as a person's avatar. Null mediaId removes the avatar.",
    input: z.object({ personId: z.string(), mediaId: z.string().nullable(), crop: box.nullish() }),
    refs: { personId: 'persons', mediaId: 'media' },
    prepare: (a, x) => {
      if (x.mediaId && media.getMedia(a, x.mediaId).kind !== 'image') throw new OpError(400, 'only a picture can be an avatar')
      return x
    },
    apply: (a, x) => people.setAvatar(a, x.personId, x.mediaId, x.crop),
    describe: (x, c) => ({ text: `${c.name(x.personId)}: ${tell('Set as avatar')}` }),
  }),
  create_place: def({
    risk: 'write',
    description: 'Add a place (village, town, parish, region) with its parent, other names and map point. Check list_places first. Give lat and lon only if sure, and say in the note where they come from; without a point it stays off the map.',
    input: places.placeInput,
    creates: true,
    prepare: (_a, x) => { if (x.parentId && !isTemp(x.parentId)) places.getPlace(x.parentId); return { ...x, kind: placeKind(x.kind) } },
    apply: (a, x) => places.savePlace(a, null, x),
    describe: (x) => ({ text: `${tell('Place')}: ${x.name}`, details: placeDetails(x) }),
  }),
  update_place: def({
    risk: 'write',
    description: 'Change a place. Only the given fields change; otherNames replaces the whole list.',
    input: z.object({ id: z.string(), patch: places.placePatch }),
    prepare: (_a, x) => { if (!isTemp(x.id)) places.getPlace(x.id); return x.patch.kind === undefined ? x : { ...x, patch: { ...x.patch, kind: placeKind(x.patch.kind) } } },
    apply: (a, x) => places.savePlace(a, x.id, { ...places.getPlace(x.id), ...x.patch }),
    describe: (x) => ({ text: `${tell('Place')}: ${isTemp(x.id) ? x.patch.name ?? x.id : places.getPlace(x.id).name}`, details: placeDetails(x.patch) }),
  }),
  merge_places: def({
    risk: 'danger',
    description: 'Merge two records of one place into one: the first keeps its name, takes the other\'s names, point and note, and every card that meant the other now means it. One undo takes it back. Find candidates with list_similar_places.',
    input: z.object({ keepId: z.string(), dropId: z.string() }),
    apply: (a, x) => places.mergePlaces(a, x.keepId, x.dropId),
    describe: (x) => ({ text: `${tell('Merge places')}: ${places.getPlace(x.dropId).name} → ${places.getPlace(x.keepId).name}` }),
  }),
}
