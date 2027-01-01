// Every tool, run for real against the invented family: what it answers must match its declared type.
import sharp from 'sharp'
import { beforeAll, describe, expect, it } from 'vitest'
import { assistantActor } from '../lib/agent/agent'
import { saveAttachment } from '../lib/agent/attachments'
import { getDb, schema } from '../lib/db'
import type { Actor } from '../lib/ops/core'
import { offered, TOOLS } from '../lib/ops/tools'
import { entryVersion } from '../lib/ops/chronicle'
import { loadFamily, owner } from './fixture-family'

let f: Awaited<ReturnType<typeof loadFamily>>
beforeAll(async () => { f = await loadFamily() })

const GED = '0 HEAD\n1 CHAR UTF-8\n0 @I1@ INDI\n1 NAME Савва /Гедкомов/\n1 BIRT\n2 DATE 1790\n1 DEAT\n2 DATE 1850\n0 TRLR\n'
const token: Actor = { ...owner, tokenId: 't1', name: 'робот' }

/** In order: later calls use what earlier ones made. A tool missing here fails the test below. */
async function cases(): Promise<[string, (made: Record<string, any>) => unknown, Actor?][]> {
  const a = assistantActor(owner)
  const text = await saveAttachment(a, Buffer.from(GED), 'древо.ged')
  const image = await saveAttachment(a, await sharp({ create: { width: 20, height: 20, channels: 3, background: '#777' } }).png().toBuffer(), 'фото.png')
  const parentLink = () => getDb().select().from(schema.parentChild).all().find((l) => l.parentId === f.nikolai.id)!.id
  const unionLink = () => getDb().select().from(schema.unions).all().find((u) => u.aId === f.nikolai.id)!.id
  return [
    ['get_overview', () => ({})],
    ['find_gaps', () => ({})],
    ['parse_table', () => ({ csv: 'Имя,Фамилия\nЗахар,Таблицын\n' })],
    ['search_people', () => ({ query: 'Соколов' })],
    ['get_person', () => ({ id: f.nikolai.id })],
    ['get_relatives', () => ({ id: f.ivan.id })],
    ['get_people', () => ({ ids: [f.ivan.id, f.maria.id, 'nobody'] })],
    ['count_relatives', () => ({ id: f.ivan.id })],
    ['count_relatives', () => ({ id: f.ivan.id, kind: 'blood', maxDegree: 2 })],
    ['how_related', () => ({ from: f.pyotr.id, to: f.nikolai.id })],
    ['list_pages', () => ({ personId: f.nikolai.id })],
    ['get_page', () => ({ id: f.life.id, raw: true })],
    ['list_photos', () => ({ personId: f.ivan.id })],
    ['list_photos', () => ({})],
    ['view_photo', () => ({ id: f.photo.id })],
    ['list_places', () => ({})],
    ['list_markers', () => ({})],
    ['get_statistics', () => ({ by: 'decade' })],
    ['find_overlaps', () => ({ place: 'Тула' })],
    ['export_text', () => ({})],
    ['preview_text', () => ({ text: 'Новый Человек b: 1800, d: 1850' })],
    ['export_gedcom', () => ({})],
    ['preview_gedcom', () => ({ text: GED })],
    ['get_history', () => ({})],
    ['my_proposals', () => ({}), token],
    ['query_people', () => ({ place: 'Тула', groupBy: 'surname' })],
    ['search_archive', () => ({ query: 'кузница' })],
    ['chronicle_put', () => ({ key: 'test-entry', entry: { from: '1900', title: { en: 'A date' } } })],
    ['list_chronicle', () => ({})],
    ['describe_app', () => ({ topic: 'map' })],
    ['list_chronicle', () => ({ key: 'test-entry' })],
    ['chronicle_delete', () => ({ key: 'test-entry', seen: entryVersion('test-entry') })],
    ['create_person', () => ({ person: { givenName: 'Тест', surname: 'Новый', birthDate: '1925', deathDate: '1950' }, relation: { type: 'son', to: f.maria.id } })],
    ['update_person', () => ({ id: f.varvara.id, patch: { deathPlace: 'Тула' } })],
    ['add_fact', () => ({ personId: f.nikolai.id, fact: { kind: 'Переезд', date: '1893', place: 'Тула', note: 'к реке' } })],
    ['add_marker', () => ({ personId: f.nikolai.id, marker: { kind: 'patriarch', from: '1890' } })],
    ['update_marker', (m) => ({ personId: f.nikolai.id, markerId: m.add_marker.markerId, to: '1920', certainty: 'family' })],
    ['remove_marker', (m) => ({ personId: f.nikolai.id, markerId: m.add_marker.markerId })],
    ['create_marker_kind', () => ({ label: 'Пасечник', icon: 'flower-2' })],
    ['update_marker_kind', (m) => ({ id: m.create_marker_kind.id, color: 'moss' })],
    ['delete_marker_kind', (m) => ({ id: m.create_marker_kind.id })],
    ['list_tie_kinds', () => ({})],
    ['add_tie', () => ({ aId: f.nikolai.id, bId: f.ivan.id, kind: 'mentorship', from: '1905', note: 'Учил ремеслу' })],
    ['update_tie', (m) => ({ id: m.add_tie.id, to: '1915', certainty: 'family' })],
    ['remove_tie', (m) => ({ id: m.add_tie.id })],
    ['set_tie_kind_hidden', () => ({ id: 'mentorship', hidden: true })],
    ['add_fact_to_people', () => ({ personIds: [f.varvara.id, f.nikolai.id], fact: { kind: 'Служба', date: '1900' } })],
    ['update_people', () => ({ changes: [{ id: f.varvara.id, patch: { deathPlace: 'Тула 2' } }, { id: f.nikolai.id, patch: { deathPlace: 'Тула 2' } }] })],
    ['add_relation', () => ({ type: 'spouse', to: f.pyotr.id, other: f.varvara.id })],
    ['update_relation', () => ({ type: 'parent', id: parentLink(), kind: 'birth', certainty: 'documented' })],
    ['update_relation', () => ({ type: 'union', id: unionLink(), place: 'Тула', startDate: '1885' })],
    ['move_relation', () => ({ type: 'union', id: unionLink(), end: 'b', to: f.maria.id })],
    ['set_parents', () => ({ childId: f.pyotr.id, parentIds: [f.ivan.id] })],
    ['create_page', () => ({ personId: f.maria.id, title: 'Заметка', markdown: 'Текст' })],
    ['update_page', (m) => ({ id: m.create_page.id, markdown: 'Другой текст' })],
    ['move_page', (m) => ({ id: m.create_page.id, position: 2 })],
    ['duplicate_page', (m) => ({ id: m.create_page.id })],
    ['upload_photo', () => ({ base64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', filename: 'p.png', personId: f.maria.id })],
    ['update_photo', () => ({ id: f.photo.id, caption: 'Свадьба' })],
    ['tag_photo', () => ({ mediaId: f.photo.id, personId: f.maria.id })],
    ['set_avatar', () => ({ personId: f.ivan.id, mediaId: f.photo.id })],
    ['create_place', () => ({ name: 'Тула', kind: 'город', otherNames: [{ name: 'Тула-град' }], lat: 54.19, lon: 37.62 })],
    ['update_place', (m) => ({ id: m.create_place.id, patch: { note: 'губернский город' } })],
    ['add_version', () => ({ personId: f.maria.id, field: 'birthPlace', value: 'Ярославль', source: { title: 'Письмо' } })],
    ['add_source', () => ({ personId: f.maria.id, title: 'Книга' })],
    ['update_source', (m) => ({ personId: f.maria.id, sourceId: m.add_source.sourceId, patch: { ref: '12' } })],
    ['remove_source', (m) => ({ personId: f.maria.id, sourceId: m.add_source.sourceId })],
    ['choose_version', () => ({ personId: f.maria.id, field: 'birthPlace', versionId: 'cur:birthPlace:Кострома' })],
    ['reject_version', () => ({ personId: f.maria.id, field: 'birthPlace', versionId: 'cur:birthPlace:Кострома', reason: 'ошибка' })],
    ['restore_version', () => ({ personId: f.maria.id, field: 'birthPlace', versionId: 'cur:birthPlace:Кострома' })],
    ['import_text', () => ({ text: 'Импорт Текстом b: 1800, d: 1850' })],
    ['import_gedcom', () => ({ text: GED })],
    ['import_kinship_case', () => ({ caseId: 'test-case', persons: 'person_id,preferred_label\nZ-1,Зоя Тестова\n' })],
    ['get_settings', () => ({})],
    ['update_settings', () => ({ familyName: 'Лесные' })],
    ['list_users', () => ({})],
    ['create_invite', () => ({ name: 'Тётя', role: 'reader' })],
    ['list_invites', () => ({})],
    ['use_tools', () => ({ groups: ['pages'] })],
    ['set_plan', () => ({ steps: [{ text: 'Шаг' }], note: 'заметка' })],
    ['focus_person', () => ({ id: f.ivan.id })],
    ['show_branch', () => ({ id: f.ivan.id, scope: 'descendants' })],
    ['show_path', () => ({ from: f.pyotr.id, to: f.nikolai.id })],
    ['set_chart_direction', () => ({ rootsBelow: true })],
    ['read_attachment', () => ({ id: text.id })],
    ['save_attachment', () => ({ id: image.id, personId: f.maria.id, caption: 'Открытка' })],
    ['import_gedcom_attachment', () => ({ id: text.id })],
    ['untag_photo', () => ({ id: getDb().select().from(schema.mediaTags).all().find((t) => t.personId === f.maria.id && t.mediaId === f.photo.id)!.id })],
    ['remove_relation', () => ({ type: 'union', id: unionLink() })],
    ['remove_parent_links', () => ({ ids: [getDb().select().from(schema.parentChild).all().find((l) => l.parentId === f.varvara.id)!.id] })],
    ['delete_photo', (m) => ({ id: m.upload_photo.id })],
    // The first page made is the person's main page, which stays while others are inside it; its copy goes.
    ['delete_page', (m) => ({ id: m.duplicate_page.id })],
    ['delete_person', (m) => ({ id: m.create_person.id })],
    ['undo', () => ({ historyId: getDb().select().from(schema.history).all().at(-1)!.id })],
    ['revoke_invite', (m) => ({ id: m.list_invites[0].id })],
    ['link_people', () => ({ parentId: f.varvara.id, childIds: [f.maria.id] })],
    ['delete_people', () => ({ ids: [f.living.id] })],
    ['list_views', () => ({})],
    ['list_archives', () => ({})],
    ['update_fact', () => ({ personId: f.nikolai.id, factId: getDb().select().from(schema.persons).all().find((x) => x.id === f.nikolai.id)!.facts.match(/"id":"([^"]+)"/)![1], patch: { note: 'к другой реке' } })],
    ['remove_fact', (m) => ({ personId: f.nikolai.id, factId: m.add_fact.factId })],
    ['add_archive', () => ({ name: 'ГАТО', address: 'Тверь' })],
    ['update_archive', (m) => ({ id: m.add_archive.id, patch: { url: 'https://example.org' } })],
    ['delete_archive', (m) => ({ id: m.add_archive.id })],
    ['create_view', () => ({ name: 'Соколовы', scope: 'descendants', focusId: f.nikolai.id })],
    ['update_view', (m) => ({ id: m.create_view.id, patch: { name: 'Потомки Николая', focusId: f.ivan.id } })],
    ['set_card_position', () => ({ personId: f.ivan.id, x: 120 })],
    ['reset_card_positions', () => ({})],
    ['delete_view', (m) => ({ id: m.create_view.id })],
    ['add_marker', () => ({ personId: f.ivan.id, marker: { kind: 'patriarch' } })],
    ['add_marker', () => ({ personId: f.ivan.id, marker: { kind: 'emigrant' } })],
    ['reorder_markers', () => ({ personId: f.ivan.id, markerIds: JSON.parse(getDb().select().from(schema.persons).all().find((x) => x.id === f.ivan.id)!.markers).map((m: { id: string }) => m.id).reverse() })],
    ['create_marker_kind', () => ({ label: 'Мельник', icon: 'wheat' })],
    ['reorder_marker_kinds', () => ({ ids: getDb().select().from(schema.markerKinds).all().filter((k) => !k.builtin).map((k) => k.id) })],
    ['set_chart_layers', () => ({ markers: false, hiddenCategories: ['health'] })],
    ['set_map_layers', () => ({ routes: 'all', hiddenKinds: ['work'] })],
    ['create_place', () => ({ name: 'Лишнее место' })],
    ['delete_place', () => ({ id: getDb().select().from(schema.places).all().find((p) => p.name === 'Лишнее место')!.id })],
    ['create_story_request', () => ({ personId: f.maria.id, tellerName: 'Тётя Нина', question: 'Как вы познакомились?' })],
    ['list_story_requests', () => ({})],
    ['revoke_story_request', () => ({ id: getDb().select().from(schema.storyRequests).all()[0].id })],
    ['find_duplicates', () => ({})],
    ['preview_merge', () => ({ keepId: f.ivan.id, dropId: f.pyotr.id })],
    ['list_similar_places', () => ({})],
    ['get_place_suggestions', () => ({ name: 'Тула' })],
    ['create_place', () => ({ name: 'Тула вторая' })],
    ['merge_places', (m) => ({ keepId: m.create_place.id, dropId: getDb().select().from(schema.places).all().find((p) => p.name === 'Тула вторая')!.id })],
    ['undo_person', () => ({ historyId: getDb().select().from(schema.history).all().filter((h) => !h.undoneAt && !h.undoOf && h.changes.includes(f.maria.id)).at(-1)!.id, personId: f.maria.id })],
    ['rollback_to', () => ({ historyId: getDb().select().from(schema.history).all().filter((h) => !h.undoneAt && !h.undoOf).at(-1)!.id })],
  ]
}

describe('tool answers', () => {
  // This runs every tool against the database in sequence, including chronicle writes.
  it('every tool answers in its declared type, and none keeps a field it does not declare', { timeout: 20_000 }, async () => {
    const table = await cases()
    expect([...new Set(table.map(([n]) => n))].sort()).toEqual(TOOLS.map((t) => t.name).filter((n) => n !== 'set_user_role').sort())
    const made: Record<string, any> = {}
    const failed: string[] = []
    for (const [name, args, as] of table) {
      const t = TOOLS.find((x) => x.name === name)!
      const actor = as ?? (offered(t.access, 'assistant') ? assistantActor(owner) : owner)
      try {
        const out = await t.run(actor, t.input.parse(args(made)))
        expect(t.output.safeParse(out).success, name).toBe(true)
        made[name] ??= out
      } catch (e) {
        failed.push(`${name}: ${(e as Error).message}`)
      }
    }
    expect(failed).toEqual([])
  })
})
