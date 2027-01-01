// How each route, separate handler and agent tool is called by the access tests: arguments the owner's own call succeeds
// with wherever that needs no outside service, so a refusal in the table is about who asked and not about what was sent.
import type { Archive } from './archive'
import { DEFAULT_LOOK } from '../../lib/chart-look'
import { CLIENT_HEADER, SYNC_PROTOCOL } from '../../lib/sync/protocol'
import { BASE, HOST } from './archive'

type Ids = Archive['ids']
interface AnyRoute { method: string; path: string }

/** The value of each `:part` of a path, by the part before it. */
const PART = (ids: Ids): Record<string, string> => ({
  persons: ids.dead, pages: ids.pageDead, doc: ids.pageDead, media: ids.photoDead, stories: ids.storyDead, places: 'place1', repositories: 'repo1', 'marker-kinds': ids.ownKind, 'tie-kinds': 'cut-off', ties: ids.tie,
  'story-requests': ids.request, history: ids.history, tags: ids.tag, shares: ids.share, tokens: ids.token, invites: ids.invite, users: ids.second, views: ids.freeView, proposals: ids.draft, chronicle: 'entry1',
  relations: 'parent', ops: '0', chats: 'chat1', keys: 'openai', custom: 'none', 'sign-in-methods': 'google', ':type': ids.link,
})
export function pathOf(r: AnyRoute, ids: Ids) {
  const values = PART(ids)
  return r.path.split('/').map((p, i, all) => {
    if (p[0] !== ':') return p
    if (r.path === 'persons/:id/contacts') return ids.alive
    if (r.path === 'stories/:id/audio') return ids.storyHeard
    const value = values[all[i - 1]]
    if (value === undefined) throw new Error(`tests/access/calls.ts: say what ${p} of ${r.path} is`)
    return value
  }).join('/')
}

const QUERY = (ids: Ids): Record<string, string> => ({
  search: 'q=DEAD-NAME', avatars: `s=64&ids=${[ids.alive, ids.secret, ids.dead].join()}`, 'persons/:id/avatar': 's=64', 'merge/preview': `keep=${ids.twin}&drop=${ids.twin2}`, 'sync/doc/:id': 'client=c',
})
const PERSON_TEXT = 'family Newcomers\n\nAnna Newcomer b: 1900, d: 1950'
const GEDCOM = '0 HEAD\n1 GEDC\n2 VERS 5.5.1\n1 CHAR UTF-8\n0 @I1@ INDI\n1 NAME Gleb /Newcomer/\n1 DEAT Y\n0 TRLR\n'
const CASE = { caseId: 'newcomers', persons: 'person_id,preferred_label,living_status\nP-1,Vera Newcomer,deceased\n' }

const BODY = (ids: Ids): Record<string, unknown> => ({
  'POST places': { name: 'New place' }, 'PUT places/:id': { name: 'Renamed' }, 'POST places/:id/merge': { from: 'place2' }, 'POST place-guesses': { placeId: 'place1', geonameId: 1 },
  'POST marker-kinds': { label: 'New kind', description: '', category: 'custom', color: 'rose', icon: 'heart', sensitive: false }, 'PUT marker-kinds/:id': { label: 'Renamed kind' }, 'POST marker-kinds/order': { ids: [ids.ownKind] },
  'PUT genogram': { identity: false }, 'PUT tie-kinds/:id': { hidden: true }, 'PUT chart-look': DEFAULT_LOOK, 'POST repositories': { name: 'New archive' }, 'PUT repositories/:id': { name: 'Renamed archive' },
  'PUT persons/:id/contacts': { phone: '1', email: '', address: '', note: '' }, 'POST views': { name: 'New view', scope: 'all', focusId: null, collapsed: [] }, 'PUT views/:id/pin': { personId: ids.dead, x: 1 },
  'PATCH me': { personId: ids.free }, 'PUT me/date-format': { format: null }, 'PUT me/assistant-shown': { on: true }, 'POST presence': { client: 'c', focusId: null },
  'POST duplicates/dismiss': { a: ids.twin, b: ids.twin2 }, 'POST merge': { keepId: ids.twin, dropId: ids.twin2, seen: ids.twinsAt },
  'POST persons': { person: { givenName: 'New', surname: 'Person', deathDate: '1900' } }, 'PATCH persons/:id': { otherNames: 'Changed' }, 'PUT persons/:id/avatar': { mediaId: null },
  'POST relations': { type: 'son', to: ids.outside, other: ids.twin }, 'POST relations/remove': { ids: [ids.link] }, 'PATCH relations/:type/:id': { certainty: 'assumed' }, 'POST relations/set-parents': { childId: ids.twin, parentIds: [ids.outside] },
  'POST relations/:type/:id/move': { end: 'parent', to: ids.outside }, 'POST ties': { aId: ids.dead, bId: ids.twin, kind: 'close' }, 'PATCH ties/:id': { note: 'changed' },
  'POST story-requests': { personId: ids.dead, tellerName: 'T', question: 'Q' }, 'PATCH stories/:id': { about: [ids.dead], baseUpdatedAt: ids.storyAt, title: 'changed' },
  'POST pages': { personId: ids.dead, title: 'New page' }, 'PATCH pages/:id': { title: 'Changed' }, 'POST pages/:id/move': { position: 2 }, 'POST pages/:id/duplicate': {},
  'PATCH media/:id': { caption: 'changed' }, 'POST media/:id/tags': { label: 'someone' }, 'POST history/:id/undo-person': { personId: ids.twin2 },
  'POST text/preview': { text: PERSON_TEXT }, 'POST text/import': { text: PERSON_TEXT }, 'POST case/preview': CASE, 'POST case/import': CASE,
  'POST proposals/suggest': { personId: ids.dead, text: 'A correction' }, 'POST shares': { name: 'New link' }, 'POST backups/full': { action: 'later' },
  'POST tokens': { name: 'New token', role: 'reader', review: true }, 'PATCH tokens/:id': { trustBulk: false }, 'PATCH settings': { familyName: 'Renamed' }, 'POST invites': { name: 'New', role: 'reader' },
  'PUT ai/keys': { service: 'openai', key: 'x' }, 'PUT assistant/provider': { provider: 'openai', key: 'x' }, 'PATCH assistant/provider': { model: 'x' }, 'PATCH users/:id': { role: 'reader' }, 'PUT users/:id/card': { personId: ids.free },
  'PUT stats': { on: false }, 'POST stats/seen': { used: 'map' }, 'PUT assistant/chats/:id': { messages: [{ id: 'q2', role: 'user', parts: [{ type: 'text', text: 'And?' }] }] },
  'PUT chronicle/:key/edit': { from: '1900', title: { en: 'T' } }, 'PATCH chronicle/:key/edit': { seen: ids.chronicleAt, title: { en: 'T' } }, 'DELETE chronicle/:key/edit': { seen: ids.chronicleAt },
  'PUT chronicle/:key': { from: '1900', title: { en: 'T' } }, 'PUT chronicle': { history: true, chronicle: true }, 'POST sync/push': syncBatch(ids, 'person.update', 'person.delete'), 'POST sync/doc/:id': { client: 'c', epoch: 'e' },
})
/** What a page of this version says of itself: an older one is not taken at its word for every kind of change. */
export const THIS_PAGE = { [CLIENT_HEADER]: `test/${SYNC_PROTOCOL}` }
/** Every kind of change a page sends in a batch, as whoever may make it would. */
export const syncChanges = (ids: Ids): Record<string, Record<string, unknown>> => ({
  'page.meta': { id: ids.pageDead, patch: { title: 'Rename' } },
  'media.update': { id: ids.photoDead, patch: { caption: 'changed' } }, 'contact.update': { id: ids.dead, patch: { phone: '123' } },
  'person.update': { id: ids.dead, patch: { otherNames: 'Changed' } }, 'person.delete': { id: ids.twin }, 'page.delete': { id: ids.pageDead },
  'tie.add': { aId: ids.dead, bId: ids.twin2, kind: 'close' }, 'tie.update': { id: ids.tie, note: 'changed' }, 'tie.remove': { id: ids.tie },
  'relation.add': { type: 'son', to: ids.outside, other: ids.twin2 }, 'relation.update': { type: 'parent', id: ids.link, certainty: 'assumed' }, 'relation.remove': { type: 'parent', id: ids.link },
})
export const syncBatch = (ids: Ids, ...names: string[]) => ({
  clientId: 'c', epoch: ids.epoch,
  mutations: names.map((name) => { const [entity, op] = name.split('.'), payload = syncChanges(ids)[name]; return { id: `change-${name}`, entity, op, key: `${name}:${payload.id ?? ''}`, payload } }),
})
const form = (fields: Record<string, string | File>) => { const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.set(k, v); return f }
const FORMS = (ids: Ids): Record<string, () => FormData> => ({
  'POST stories': () => form({ story: JSON.stringify({ title: 'Told', body: 'Words', about: [ids.dead] }) }),
  'POST media': () => form({ file: new File([PIXEL], 'x.png', { type: 'image/png' }) }),
  'POST transcribe': () => form({ file: new File(['x'], 'x.webm') }),
})
export const PIXEL = new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'))

/** One request as a page of the app, or a program with a token, would send it. */
export function request(method: string, url: string, who: Record<string, string>, body?: unknown, extra: Record<string, string> = {}) {
  const headers = new Headers({ host: HOST, ...who, ...extra })
  if (method !== 'GET' && !who.authorization) { headers.set('origin', BASE); headers.set('sec-fetch-site', 'same-origin') }
  if (body !== undefined && !(body instanceof FormData) && !headers.has('content-type')) headers.set('content-type', 'application/json')
  return new Request(`${BASE}/${url}`, { method, headers, body: body === undefined ? undefined : body instanceof FormData || typeof body === 'string' ? body : JSON.stringify(body) })
}
export function routeRequest(r: AnyRoute, ids: Ids, who: Record<string, string>, path = pathOf(r, ids), query = QUERY(ids)[r.path] ?? '') {
  const key = `${r.method} ${r.path}`
  const url = `api/v1/${path}${query ? `?${query}` : ''}`
  const version: Record<string, string> = r.path === 'chronicle/:key' ? { 'if-match': String(ids.chronicleAt) } : r.path === 'sync/push' ? THIS_PAGE : {}
  if (r.method === 'GET') return request('GET', url, who)
  if (r.path.startsWith('gedcom/')) return request(r.method, url, who, GEDCOM, { 'content-type': 'text/plain' })
  const body = FORMS(ids)[key]?.() ?? BODY(ids)[key] ?? (r.method === 'DELETE' ? undefined : {})
  return request(r.method, url, who, body, version)
}

/** Arguments for every tool. `own`: a change made by the token that calls, since it may take back only its own. `file`: one this person gave the assistant. */
export const toolArgs = (ids: Ids, own = { historyId: ids.history, personId: ids.twin2 }, file = 'none'): Record<string, Record<string, unknown>> => ({
  get_overview: {}, describe_app: {}, find_gaps: {}, parse_table: { csv: 'name,born\nAnna,1900' }, search_people: { query: 'DEAD-NAME' }, list_markers: {}, list_chronicle: {}, list_views: {}, list_archives: {}, list_tie_kinds: {},
  get_person: { id: ids.dead }, get_people: { ids: [ids.dead] }, get_relatives: { id: ids.dead }, count_relatives: { id: ids.dead }, get_statistics: {}, find_overlaps: {}, how_related: { from: ids.dead, to: ids.outside }, list_pages: { personId: ids.dead }, get_page: { id: ids.pageDead },
  list_photos: {}, list_places: {}, export_text: {}, preview_text: { text: PERSON_TEXT }, export_gedcom: {}, preview_gedcom: { text: GEDCOM }, get_history: {}, my_proposals: {}, query_people: {}, search_archive: { query: 'DEAD-FACT' },
  chronicle_put: { key: 'new-entry', entry: { from: '1900', title: { en: 'T' } } }, chronicle_delete: { key: 'entry1', seen: ids.chronicleAt },
  create_person: { person: { givenName: 'New', surname: 'Person' } }, update_person: { id: ids.dead, patch: { otherNames: 'Changed' } }, add_fact: { personId: ids.dead, fact: { kind: 'Move' } },
  add_marker: { personId: ids.dead, marker: { kind: 'matriarch' } }, update_marker: { personId: ids.dead, markerId: 'm2', note: 'changed' }, remove_marker: { personId: ids.dead, markerId: 'm2' },
  create_marker_kind: { label: 'New kind' }, update_marker_kind: { id: ids.ownKind, label: 'Renamed' }, delete_marker_kind: { id: ids.ownKind },
  add_tie: { aId: ids.dead, bId: ids.twin, kind: 'close' }, update_tie: { id: ids.tie, note: 'changed' }, remove_tie: { id: ids.tie }, set_tie_kind_hidden: { id: 'cut-off', hidden: true },
  update_people: { changes: [{ id: ids.dead, patch: { otherNames: 'Changed' } }] }, add_fact_to_people: { personIds: [ids.dead], fact: { kind: 'Move' } }, delete_people: { ids: [ids.twin] }, link_people: { parentId: ids.outside, childIds: [ids.twin] },
  delete_person: { id: ids.twin }, add_relation: { type: 'son', to: ids.outside, other: ids.twin }, update_relation: { type: 'parent', id: ids.link, certainty: 'assumed' }, move_relation: { type: 'parent', id: ids.link, end: 'parent', to: ids.outside },
  set_parents: { childId: ids.twin, parentIds: [ids.outside] }, remove_relation: { type: 'parent', id: ids.link }, remove_parent_links: { ids: [ids.link] },
  create_page: { personId: ids.dead, title: 'New page' }, update_page: { id: ids.pageDead, title: 'Changed' }, move_page: { id: ids.pageDead, position: 2 }, duplicate_page: { id: ids.pageDead }, delete_page: { id: ids.pageDead },
  upload_photo: { base64: Buffer.from(PIXEL).toString('base64'), filename: 'x.png' }, update_photo: { id: ids.photoDead, caption: 'changed' }, delete_photo: { id: ids.photoDead }, tag_photo: { mediaId: ids.photoDead, label: 'someone' }, untag_photo: { id: ids.tag },
  set_avatar: { personId: ids.dead, mediaId: null }, create_place: { name: 'New place' }, update_place: { id: 'place1', patch: { name: 'Renamed' } }, merge_places: { keepId: 'place1', dropId: 'place2' },
  add_version: { personId: ids.dead, field: 'birthPlace', value: 'Somewhere', source: { title: 'A book' } }, add_source: { personId: ids.dead, title: 'A book' }, update_source: { personId: ids.dead, sourceId: 'src1', patch: { title: 'Changed' } }, remove_source: { personId: ids.dead, sourceId: 'src1' },
  choose_version: { personId: ids.dead, field: 'birthPlace', versionId: 'cl1' }, reject_version: { personId: ids.dead, field: 'birthPlace', versionId: 'cl1', reason: 'wrong' }, restore_version: { personId: ids.dead, field: 'birthPlace', versionId: 'cl1' },
  import_text: { text: PERSON_TEXT }, import_gedcom: { text: GEDCOM }, import_kinship_case: CASE, undo: { historyId: own.historyId }, undo_person: own, rollback_to: { historyId: ids.history },
  update_fact: { personId: ids.dead, factId: 'fact1', patch: { note: 'changed' } }, remove_fact: { personId: ids.dead, factId: 'fact1' }, delete_place: { id: 'place1' }, add_archive: { name: 'New archive' }, update_archive: { id: 'repo1', patch: { name: 'Changed' } }, delete_archive: { id: 'repo1' },
  create_view: { name: 'New view' }, update_view: { id: ids.freeView, patch: { name: 'Changed' } }, delete_view: { id: ids.freeView }, set_card_position: { personId: ids.dead, x: 1 }, reset_card_positions: {}, reorder_markers: { personId: ids.dead, markerIds: ['m2', 'm1', 'm3', 'm4', 'm5', 'm6'] }, reorder_marker_kinds: { ids: [ids.ownKind] },
  get_settings: {}, update_settings: { familyName: 'Renamed' }, list_users: {}, set_user_role: { id: ids.second, role: 'reader' }, list_invites: {}, create_invite: { name: 'New', role: 'reader' }, revoke_invite: { id: ids.invite },
  use_tools: { groups: ['people'] }, set_plan: { steps: [{ text: 'one' }] }, focus_person: { id: ids.dead }, show_branch: { id: ids.dead, scope: 'near' }, show_path: { from: ids.twin2, to: ids.twinChild }, set_chart_layers: { markers: true }, set_map_layers: { people: true }, set_chart_direction: { rootsBelow: true },
  list_story_requests: {}, create_story_request: { personId: ids.dead }, revoke_story_request: { id: ids.request }, find_duplicates: {}, preview_merge: { keepId: ids.twin, dropId: ids.twin2 }, list_similar_places: {}, get_place_suggestions: { placeId: 'place1' },
  view_photo: { id: ids.photoDead }, read_attachment: { id: file }, save_attachment: { id: file }, import_gedcom_attachment: { id: file },
})

/** The same tools asked for more: a call that would take something away is met as the deletion it is. */
export const toolVariants = (ids: Ids): Record<string, [string, object][]> => ({
  import_gedcom: [['replacing the tree', { mode: 'replace' }]],
  update_person: [['a fact left out', { patch: { facts: [] } }]],
  update_fact: [['a witness left out', { factId: 'fact1', patch: { people: [] } }]],
  set_parents: [['a parent dropped', { childId: ids.twinChild, parentIds: [ids.outside] }]],
  chronicle_put: [['words left out', { key: 'entry1', seen: ids.chronicleAt }]],
  update_page: [['its text left out', { content: [{ type: 'paragraph', content: [] }], intentional: true }]],
  update_place: [['a name left out', { patch: { otherNames: [] } }]],
  update_tie: [['between other people', { aId: ids.outside }]],
  reset_card_positions: [['some placed', { viewId: ids.freeView }]],
})
