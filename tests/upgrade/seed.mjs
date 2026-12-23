// Runs INSIDE an extracted old release (tests/upgrade/run.mjs does that): fills a data folder with an invented family, using
// that release's own code where it has an operation for it (people, relations, pages, history) and plain rows for everything else
// (accounts, tokens, settings, views, places, stories, markers, ties ...), only in the tables and columns that release has.
// Env: TAG_DIR (the extracted release), DATA_DIR (the folder to fill), TAG. Writes DATA_DIR/seed-log.json (what was and was not
// seeded, so a gap in coverage is visible rather than silent). The family is the Sokolovs: invented, nothing real.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const TAG_DIR = process.env.TAG_DIR
const OUT = process.env.DATA_DIR
const load = (p) => import(path.join(TAG_DIR, p))
const log = { seeded: {}, skipped: [], errors: [] }
const step = async (name, fn) => { try { const r = await fn(); log.seeded[name] = r ?? true } catch (e) { log.errors.push(`${name}: ${e?.message ?? e}`) } }

const { getDb } = await load('lib/db/index.ts')
const db = getDb()
const sqlite = db.$client
const has = (t) => !!sqlite.prepare("select 1 from sqlite_master where type = 'table' and name = ?").get(t)
const colsOf = (t) => sqlite.prepare(`pragma table_info(${t})`).all()
const hasCol = (t, c) => colsOf(t).some((x) => x.name === c)
/** Inserts one row into a table if this release has it; columns it does not have are dropped; required ones left out are filled. */
function ins(table, row) {
  if (!has(table)) { if (!log.skipped.includes(table)) log.skipped.push(table); return false }
  const cs = colsOf(table)
  const r = {}
  for (const c of cs) if (c.name in row) r[c.name] = row[c.name]
  for (const c of cs) if (c.notnull && c.dflt_value === null && !c.pk && !(c.name in r)) r[c.name] = /int|real/i.test(c.type) ? 0 : ''
  const keys = Object.keys(r)
  sqlite.prepare(`insert into ${table} (${keys.map((k) => `"${k}"`).join(',')}) values (${keys.map(() => '?').join(',')})`).run(...keys.map((k) => r[k]))
  return true
}
const upd = (table, id, patch, key = 'id') => {
  if (!has(table)) return
  const r = Object.fromEntries(Object.entries(patch).filter(([k]) => hasCol(table, k)))
  const keys = Object.keys(r)
  if (keys.length) sqlite.prepare(`update ${table} set ${keys.map((k) => `"${k}" = ?`).join(',')} where ${key} = ?`).run(...keys.map((k) => r[k]), id)
}

let seed = 20261219
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const pick = (a) => a[Math.floor(rnd() * a.length)]
const T0 = 1700000000000
const owner = { userId: 'u-owner', name: 'Ольга Соколова', role: 'owner', personId: null }

// ---- accounts: an owner, an editor, a reader, with sessions and a password account
await step('users', () => {
  const roles = [['u-owner', 'Ольга Соколова', 'olga@example.invalid', 'owner'], ['u-editor', 'Дмитрий Соколов', 'dmitry@example.invalid', 'editor'], ['u-reader', 'Мика Соколова', 'mika@example.invalid', 'reader'], ['u-reader2', 'Layla Haddad', 'layla@example.invalid', 'reader']]
  for (const [id, name, email, role] of roles) {
    ins('user', { id, name, email, email_verified: 1, created_at: T0, updated_at: T0, role })
    ins('account', { id: `acc-${id}`, account_id: id, provider_id: 'credential', user_id: id, password: 'scrypt-fake-hash-' + id, created_at: T0, updated_at: T0 })
    ins('session', { id: `ses-${id}`, token: `tok-${id}`, user_id: id, expires_at: T0 * 2, created_at: T0, updated_at: T0, user_agent: 'seed' })
  }
  ins('verification', { id: 'ver-1', identifier: 'olga@example.invalid', value: 'abc', expires_at: T0 * 2, created_at: T0, updated_at: T0 })
  return roles.length
})

// ---- people and relations, with the release's own operations
const people = await load('lib/ops/people.ts')
const pages = await load('lib/ops/pages.ts')
const P = {}
const FAM = [
  ['nik', 'Николай', 'Соколов', 'M', '1902', '1971', null],
  ['ann', 'Анна', 'Соколова', 'F', '1906', '1988', { type: 'spouse', to: 'nik' }],
  ['ser', 'Сергей', 'Соколов', 'M', '1930', '2009', { type: 'son', to: 'nik', other: 'ann' }],
  ['mar', 'Мария', 'Соколова', 'F', '1933', '', { type: 'daughter', to: 'nik', other: 'ann' }],
  ['pav', 'Павел', 'Соколов', 'M', '1936', '2001', { type: 'son', to: 'nik', other: 'ann' }],
  ['olg', 'Ольга', 'Петрова', 'F', '1932', '', { type: 'spouse', to: 'ser' }],
  ['dmi', 'Дмитрий', 'Соколов', 'M', '1958', '', { type: 'son', to: 'ser', other: 'olg' }],
  ['ele', 'Елена', 'Соколова', 'F', '1961', '', { type: 'daughter', to: 'ser', other: 'olg' }],
  ['yuk', 'Yuki', 'Tanaka', 'F', '1960', '', { type: 'spouse', to: 'dmi' }],
  ['ivn', 'Иван', 'Соколов', 'M', '1985', '', { type: 'son', to: 'dmi', other: 'yuk' }],
  ['mik', 'Мика', 'Соколова', 'F', '1988', '', { type: 'daughter', to: 'dmi', other: 'yuk' }],
  ['han', 'Hans', 'Müller', 'M', '1930', '1999', { type: 'spouse', to: 'mar' }],
  ['gre', 'Greta', 'Müller', 'F', '1960', '', { type: 'daughter', to: 'mar', other: 'han' }],
  ['oma', 'Omar', 'Haddad', 'M', '1958', '', { type: 'spouse', to: 'gre' }],
  ['lay', 'Layla', 'Haddad', 'F', '1990', '', { type: 'daughter', to: 'gre', other: 'oma' }],
  ['ioa', 'Ioanna', 'Papas', 'F', '1940', '', { type: 'spouse', to: 'pav' }],
  ['kos', 'Kostas', 'Sokolov', 'M', '1965', '', { type: 'son', to: 'pav', other: 'ioa' }],
  ['ver', 'Вера', 'Иванова', 'F', '1880', '1945', { type: 'mother', to: 'ann' }],
  ['fed', 'Фёдор', 'Иванов', 'M', '1878', '1942', { type: 'father', to: 'ann' }],
  ['ste', 'Степан', 'Иванов', 'M', '1904', '1943', { type: 'son', to: 'fed', other: 'ver' }],
  ['kim', 'Kim', 'Lee', 'U', '1970', '', null],
  ['pri', 'Приватный', 'Человек', 'F', '2012', '', { type: 'daughter', to: 'ivn' }],
]
await step('people', () => {
  let n = 0
  for (const [key, g, s, sex, b, d, rel] of FAM) {
    const relation = rel ? { type: rel.type, to: P[rel.to], ...(rel.other ? { otherParentId: P[rel.other] } : {}) } : undefined
    const p = people.createPerson(owner, { givenName: g, surname: s, ...(sex !== 'U' ? { sex } : {}), birthDate: b, deathDate: d, birthPlace: pick(['Кострома', 'Москва', 'Tokyo', 'Hamburg', 'Athens', 'Дамаск']) }, relation)
    P[key] = p.id
    n++
  }
  return n
})
await step('person-fields', () => {
  const set = (k, patch) => upd('persons', P[k], patch)
  set('nik', { patronymic: 'Фёдорович', other_names: 'Коля', sources: JSON.stringify([{ id: 'src-1', title: 'Метрическая книга 1902', ref: 'ЦГАКО Ф.12', page: 'л. 14', url: 'https://example.invalid/book', reliability: 'original' }]), certainty: 'documented', no_children: 0 })
  set('ann', { maiden_name: 'Иванова', claims: JSON.stringify([{ id: 'cl-1', field: 'birthDate', value: '1906', sourceId: 'src-1', status: 'accepted', reason: '', at: T0 }, { id: 'cl-2', field: 'birthDate', value: '1905', sourceId: null, status: 'rejected', reason: 'Семейное предание', at: T0 }]) })
  set('ser', { facts: JSON.stringify([{ kind: 'Работа', date: '1955–1990', place: 'Кострома', note: 'Инженер на заводе', source: 'Трудовая книжка' }, { kind: 'Переезд', date: '1962', place: 'Москва', note: '' }]), tags: JSON.stringify(['Соколовы', 'Фронт']) })
  set('pav', { keep_private: 1, tags: JSON.stringify(['Соколовы']) })
  set('mik', { never_married: 1, tags: JSON.stringify(['Соколовы', 'Токио']) })
  set('kim', { no_children: 1 })
  set('pri', { living: 1, keep_private: 1 })
  for (const k of Object.keys(P)) if (!['nik', 'ann', 'ser', 'pav', 'ver', 'fed', 'ste', 'han'].includes(k)) upd('persons', P[k], { living: ['mar', 'olg'].includes(k) ? 1 : 1 })
  for (const k of ['nik', 'ann', 'ser', 'pav', 'ver', 'fed', 'ste', 'han']) upd('persons', P[k], { living: 0 })
  return Object.keys(P).length
})
await step('relation-kinds', () => {
  // The kinds the app lets a person choose: adopted, foster, step; a civil union that ended; certainty.
  const pc = (parent, child, kind, certainty) => sqlite.prepare('update parent_child set kind = ?, certainty = ? where parent_id = ? and child_id = ?').run(kind, certainty, P[parent], P[child])
  pc('ioa', 'kos', 'adopted', 'documented')
  pc('olg', 'dmi', 'step', 'family')
  pc('ver', 'ste', 'birth', 'assumed')
  const un = sqlite.prepare('update unions set kind = ?, start_date = ?, end_date = ?, place = ?, certainty = ? where (a_id = ? and b_id = ?) or (a_id = ? and b_id = ?)')
  un.run('marriage', '1928', '1971', 'Кострома', 'documented', P.nik, P.ann, P.ann, P.nik)
  un.run('civil', '1990', '2004', 'Tokyo', 'family', P.dmi, P.yuk, P.yuk, P.dmi)
  if (hasCol('unions', 'end_kind')) {
    sqlite.prepare("update unions set end_kind = 'widowed' where (a_id = ? and b_id = ?) or (a_id = ? and b_id = ?)").run(P.nik, P.ann, P.ann, P.nik)
    sqlite.prepare("update unions set end_kind = 'divorced' where (a_id = ? and b_id = ?) or (a_id = ? and b_id = ?)").run(P.dmi, P.yuk, P.yuk, P.dmi)
  }
  return sqlite.prepare('select count(*) c from unions').get().c
})

// ---- places, with links from cards
await step('places', () => {
  const rows = [['pl-ru', 'Россия', 'country', null], ['pl-kos', 'Костромская губерния', 'region', 'pl-ru'], ['pl-uy', 'Костромской уезд', 'district', 'pl-kos'], ['pl-vil', 'село Никольское', 'village', 'pl-uy'], ['pl-jp', 'Япония', 'country', null], ['pl-tk', 'Tokyo', 'city', 'pl-jp']]
  for (const [id, name, kind, parent_id] of rows) ins('places', { id, name, kind, parent_id, other_names: JSON.stringify([{ name: 'Никольское-на-Волге', years: '1900-1930' }]), lat: 57.77, lon: 40.93, note: 'выдуманное место', updated_at: T0 })
  upd('persons', P.nik, { birth_place: 'село Никольское', birth_place_id: 'pl-vil' })
  upd('persons', P.yuk, { birth_place: 'Tokyo', birth_place_id: 'pl-tk' })
  ins('repositories', { id: 'rep-1', name: 'Государственный архив Костромской области', address: 'Кострома', url: 'https://example.invalid/archive', note: 'Ф.12', updated_at: T0 })
  ins('contacts', { id: 'ct-1', person_id: P.dmi, phone: '+7 000 000-00-00', email: 'dmitry@example.invalid', address: 'Москва', note: 'только по вечерам' })
  return rows.length
})

// ---- photos: real small PNG files, rows, frames on faces, avatars
const crc = (() => { const t = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c }); return (b) => { let c = -1; for (const x of b) c = t[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0 } })()
const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4); data.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + data.length)), 8 + data.length); return b }
const png = (w, h, [r, g, bl]) => { const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, () => [r, g, bl]).flat())]); const raw = Buffer.concat(Array.from({ length: h }, () => row)); const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]) }
const mediaIds = []
await step('media', () => {
  fs.mkdirSync(path.join(OUT, 'media'), { recursive: true })
  for (let i = 0; i < 8; i++) {
    const id = `photo-${i}`
    const filename = `${id}.png`
    fs.writeFileSync(path.join(OUT, 'media', filename), png(8 + i, 6 + i, [30 * i % 255, 200 - 20 * i, 90 + 10 * i]))
    ins('media', { id, kind: 'image', filename, original_name: `IMG_${1000 + i}.png`, mime: 'image/png', width: 8 + i, height: 6 + i, size: fs.statSync(path.join(OUT, 'media', filename)).size, caption: `Фото ${i} / Photo ${i} 📷`, date: `19${50 + i}`, place: 'Кострома', uploaded_by: 'u-owner', created_at: T0 + i })
    mediaIds.push(id)
  }
  // an audio file for a voice story
  fs.writeFileSync(path.join(OUT, 'media', 'voice-0.webm'), Buffer.from('1a45dfa3 not-really-audio-but-bytes 0123456789', 'utf8'))
  ins('media', { id: 'voice-0', kind: 'audio', filename: 'voice-0.webm', original_name: 'story.webm', mime: 'audio/webm', size: 46, uploaded_by: 'u-owner', created_at: T0 + 100 })
  ins('media_tags', { id: 'mt-1', media_id: 'photo-0', person_id: P.nik, x: 0.1, y: 0.1, w: 0.3, h: 0.4 })
  ins('media_tags', { id: 'mt-2', media_id: 'photo-0', person_id: P.ann, label: null, x: 0.5, y: 0.1, w: 0.3, h: 0.4 })
  ins('media_tags', { id: 'mt-3', media_id: 'photo-1', person_id: colsOf('media_tags').find((c) => c.name === 'person_id')?.notnull ? P.lay : null, label: 'Соседка Нина', x: 0.2, y: 0.2, w: 0.2, h: 0.2 })
  ins('media_tags', { id: 'mt-4', media_id: 'photo-2', person_id: P.ser })
  upd('persons', P.nik, { avatar_media_id: 'photo-0', avatar_crop: JSON.stringify({ x: 0.1, y: 0.1, w: 0.3, h: 0.4 }) })
  upd('persons', P.ann, { avatar_media_id: 'photo-0', avatar_crop: JSON.stringify({ x: 0.5, y: 0.1, w: 0.3, h: 0.4 }) })
  return mediaIds.length + 1
})

// ---- pages inside cards: trees, several top-level pages for some people (older versions allowed that), rich text
const text = (s, styles = {}) => ({ type: 'text', text: s, styles })
const paras = ['Родился в селе под Костромой, строил дома по всему уезду.', 'He moved to the city in 1923 and worked at the mill.', '祖父は1931年に東京へ移った。', 'وُلد في القرية عام ١٩٠٢', 'Строка с эмодзи 🧵 и флагом 🇷🇺 и семьёй 👨‍👩‍👧.', 'Σχολείο και δουλειά', 'ילד בכפר קטן']
function blocks(i) {
  const keys = Object.values(P)
  const t = paras[i % paras.length]
  return [
    { id: `style${i}`, type: 'paragraph', props: { textAlignment: 'right', backgroundColor: 'yellow' }, content: [text('Цветной текст', { textColor: 'red', backgroundColor: 'blue' }), text('код', { code: true })] },
    { id: `code${i}`, type: 'codeBlock', props: { language: 'javascript' }, content: [text('const year = 1902')] },
    { id: `toggle${i}`, type: 'toggleListItem', content: [text('Подробнее')], children: [{ id: `inside${i}`, type: 'paragraph', content: [text('Подробности')] }] },
    { id: `line${i}`, type: 'divider' },
    { id: `table${i}`, type: 'table', content: { type: 'tableContent', rows: [{ cells: ['Год', 'Место'] }, { cells: ['1902', 'Кострома'] }] } },
    ...['file', 'video', 'audio'].map(type => ({ id: type + i, type, props: { name: type + i, caption: 'Подпись ' + type, url: '/api/v1/media/voice-0/file' } })),
    { id: `h${i}`, type: 'heading', props: { level: 1 + (i % 3) }, content: [text(`Раздел ${i}`, { bold: true })], children: [] },
    { id: `p${i}`, type: 'paragraph', props: {}, content: [text(t), text(' курсив ', { italic: true }), text('подчёркнуто', { underline: true }), text(' зачёркнуто', { strike: true })], children: [] },
    { id: `l${i}`, type: 'bulletListItem', props: {}, content: [text(t)], children: [{ id: `l${i}c`, type: 'bulletListItem', props: {}, content: [text('вложенный пункт')], children: [] }] },
    { id: `n${i}`, type: 'numberedListItem', props: {}, content: [text('первый')], children: [] },
    { id: `q${i}`, type: 'quote', props: {}, content: [text('«Цитата из письма» — тире', { italic: true })], children: [] },
    ...(mediaIds.length ? [{ id: `i${i}`, type: 'image', props: { url: `/api/v1/media/${mediaIds[i % mediaIds.length]}/file?size=medium`, caption: 'Фото / Photo 📷' }, children: [] }] : []),
    { id: `m${i}`, type: 'paragraph', props: {}, content: [text('См. '), { type: 'mention', props: { personId: keys[i % keys.length], label: 'Родственник' } }, text(' и '), { type: 'link', href: 'https://example.org/archive?a=1&b=2', content: [text('ссылка', { bold: true })] }], children: [] },
    { id: `c${i}`, type: 'paragraph', props: {}, content: [text(t), { type: 'citation', props: { sourceId: 'src-1', label: 'Метрическая книга' } }, { type: 'tag', props: { name: 'война' } }, { type: 'unverified', props: {} }], children: [] },
    { id: `k${i}`, type: 'checkListItem', props: { checked: i % 2 === 0 }, content: [text('сделать копию письма')], children: [] },
  ]
}
const picker = ['📖', '🎖️', '✉️', '📜', '🏠', '📷', '🎓', '⚓', '🌾', '🛠️', '❤️', '🗺️']
const pageIds = []
await step('pages', () => {
  let n = 0
  let first
  for (const [pi, key] of Object.keys(P).entries()) {
    const personId = P[key]
    const made = []
    const total = pi % 7 === 0 ? 0 : 3 + (pi % 5)
    for (let i = 0; i < total; i++) {
      // the first page is the biography; the next ones: some at the top level next to it (as released versions allowed), some nested
      const parent = i >= 2 && made.length ? made[Math.floor(rnd() * made.length)].id : (i === 1 && pi % 2 ? made[0].id : null)
      const pg = pages.createPage(owner, { personId, title: i === 0 ? 'Биография' : pick(['Письма', 'Фронт', 'Заметки 🧵', 'Wspomnienia', '家族の記録', 'Родословная по матери']), icon: i === 0 ? '📖' : pick(['', ...picker, '🧵', '📚', '🏳️‍🌈', 'plain text']), parentPageId: parent, content: blocks(n++) })
      made.push({ id: pg.id })
      pageIds.push(pg.id)
      if (!first) first = pg.id
    }
    // explicit sibling order
    made.forEach((m, i) => { try { pages.updatePage(owner, m.id, { position: (made.length - i) * 10 + (i % 3 ? 0.5 : 0) }) } catch { /* a release that has no position input */ } })
  }
  if (has('page_ydocs')) pages.updatePage(owner, first, { content: [...blocks(0), { id: 'child', type: 'pageLink', props: { pageId: pageIds[1] } }] })
  for (let i = 0; i < 2; i++) pageIds.push(pages.createPage(owner, { personId: P.ann, title: '', parentPageId: first, content: [] }).id)
  try { pages.updatePage(owner, first, { icon: '🎖️', title: 'Биография (правка)' }) } catch { /* ok */ }
  return pageIds.length
})
await step('person-edit-and-history', async () => {
  // more history: edits, a deleted person's undo, a rejected suggestion; the release's own undo
  people.updatePerson(owner, P.kos, { givenName: 'Костас' })
  const core = await load('lib/ops/core.ts')
  const last = sqlite.prepare('select id from history order by at desc, rowid desc limit 1').get().id
  try { core.undo(owner, last, 'Undo') } catch (e) { log.errors.push('undo: ' + e.message) }
  return sqlite.prepare('select count(*) c from history').get().c
})

// ---- stories, story links, requests
await step('stories', () => {
  ins('stories', { id: 'st-1', title: 'Рассказ бабушки', body: 'Как мы ехали в эвакуацию / How we were evacuated 🚂', teller_name: 'Мария', told_on: '1998', media_id: 'voice-0', duration_sec: 95, keep_private: 0, created_by: 'u-owner', created_at: T0, updated_at: T0 })
  ins('stories', { id: 'st-2', title: 'Семейная тайна', body: 'Только для редакторов', teller_name: '', told_on: '', keep_private: 1, created_by: 'u-owner', created_at: T0 + 1, updated_at: T0 + 1 })
  ins('story_people', { id: 'sp-1', story_id: 'st-1', person_id: P.nik, role: 'about' })
  ins('story_people', { id: 'sp-2', story_id: 'st-1', person_id: P.mar, role: 'teller' })
  ins('story_people', { id: 'sp-3', story_id: 'st-2', person_id: P.pav, role: 'about' })
  ins('story_requests', { id: 'sr-1', token_hash: 'hash-sr-1', person_id: P.nik, teller_name: 'Мария', question: 'Что вы помните о деде?', created_by: 'u-owner', created_at: T0, received: 1 })
  return 2
})

// ---- branches/views, share links, invites, tokens, proposals
await step('views-and-access', () => {
  ins('views', { id: 'main', name: '', scope: 'all', focus_id: null, collapsed: '[]', pins: JSON.stringify({ [P.nik]: 120.5, [P.ann]: 240 }), created_by: 'u-owner', updated_at: T0 })
  ins('views', { id: 'v-soko', name: 'Ветка Соколовых', scope: 'descendants', focus_id: P.nik, collapsed: JSON.stringify([P.pav]), pins: JSON.stringify({ [P.ser]: 10 }), created_by: 'u-owner', updated_at: T0 })
  ins('views', { id: 'v-ivan', name: 'Предки Анны', scope: 'ancestors', focus_id: P.ann, collapsed: '[]', pins: '{}', created_by: 'u-editor', updated_at: T0 })
  ins('views', { id: 'v-near', name: 'Рядом с Дмитрием', scope: 'near', focus_id: P.dmi, collapsed: '[]', pins: '{}', created_by: 'u-owner', updated_at: T0 })
  ins('share_links', { id: 'sh-1', token_hash: 'hash-sh-1', name: 'Для тёти', view_id: 'v-soko', password_hash: 'pw-hash', created_by: 'u-owner', created_at: T0, opens: 7 })
  ins('share_links', { id: 'sh-2', token_hash: 'hash-sh-2', name: 'Всей семье', view_id: null, created_by: 'u-owner', created_at: T0, expires_at: T0 * 2, opens: 2 })
  ins('invites', { id: 'inv-1', token_hash: 'hash-inv-1', name: 'Greta', role: 'editor', person_id: P.gre, created_by: 'u-owner', created_at: T0, expires_at: T0 * 2 })
  ins('invites', { id: 'inv-2', token_hash: 'hash-inv-2', name: 'Layla', role: 'reader', person_id: P.lay, user_id: 'u-reader2', created_by: 'u-owner', created_at: T0, expires_at: T0 * 2, used_at: T0 + 5 })
  ins('api_tokens', { id: 'tk-1', name: 'Помощник (чтение)', token_hash: 'hash-tk-1', role: 'reader', review: 1, created_by: 'u-owner', created_at: T0, last_used_at: T0 + 9 })
  ins('api_tokens', { id: 'tk-2', name: 'Агент-редактор', token_hash: 'hash-tk-2', role: 'editor', review: 1, created_by: 'u-owner', created_at: T0 })
  ins('api_tokens', { id: 'tk-3', name: 'Старый', token_hash: 'hash-tk-3', role: 'editor', review: 0, created_by: 'u-owner', created_at: T0, revoked_at: T0 + 3 })
  const pageForOp = pageIds[0]
  ins('proposals', { id: 'pr-1', author_id: 'tk-2', author_kind: 'token', author_name: 'Агент-редактор', token_id: 'tk-2', token_name: 'Агент-редактор', status: 'pending', ops: JSON.stringify([{ op: 'create_page', args: { personId: P.nik, title: 'Черновик агента', icon: '🧵', content: [] } }, { op: 'update_page', args: { id: pageForOp, icon: '📚' } }]), id_map: '{}', created_at: T0 })
  ins('proposals', { id: 'pr-2', author_id: 'u-reader', author_kind: 'user', author_name: 'Мика Соколова', status: 'rejected', ops: JSON.stringify([{ op: 'update_person', args: { id: P.mik, birthDate: '1989' } }]), id_map: '{}', created_at: T0, resolved_at: T0 + 1, resolved_by: 'u-owner' })
  return 4
})

// ---- the chronicle (1.8+), genogram markers and relationship lines (1.10+), shared editing state (1.10+)
await step('chronicle', () => {
  const zones = (i) => ({ kind: 'zones', zones: [{ id: 'z1', name: { en: 'Zone', ru: 'Зона' }, tone: 1, stages: [{ at: `${1914 + i * 10}`, outline: { type: 'Polygon', coordinates: [[[30, 50], [31, 50], [31, 51], [30, 51], [30, 50]]] }, label: [30.5, 50.5] }] }] })
  for (let i = 0; i < 5; i++) ins('chronicle', { id: `ch-${i}`, key: `event-${i}`, from_year: 1914 + i * 10, to_year: 1918 + i * 10, date_from: `${1914 + i * 10}`, date_to: `${1918 + i * 10}`, lead: i === 0 ? 1 : 0, names_people: i === 1 ? 1 : 0, title: JSON.stringify({ en: `Event ${i}`, ru: `Событие ${i}` }), body: JSON.stringify({ en: 'An invented description.', ru: 'Выдуманное описание.' }), link: JSON.stringify({ en: 'https://example.invalid/e' }), shape: i % 2 ? JSON.stringify(zones(i)) : null, shape_kind: i % 2 ? 'zones' : null, people: JSON.stringify(i === 1 ? [{ personId: P.nik, at: '1924', text: { en: 'Was there.' } }] : []), created_by: 'agent', updated_by: 'agent', created_at: T0, updated_at: T0 })
  return 5
})
const cat = has('marker_kinds') ? await load('lib/genogram-catalogue.ts') : null
await step('markers', () => {
  if (!cat || !hasCol('persons', 'markers')) return 'n/a'
  const ids = cat.MARKERS.map((m) => m.id)
  const keys = Object.keys(P)
  // every marker of this release's catalogue is put on some card, so none can be lost without it showing
  const by = new Map(keys.map((k) => [k, []]))
  ids.forEach((id, i) => by.get(keys[i % keys.length]).push({ id: `mk-${i}`, kind: id, note: i % 3 ? '' : 'заметка ✍️', from: i % 4 ? '' : '1950', to: '', source: '', certainty: pick(['documented', 'family', 'assumed']), ...(i % 5 === 0 ? { visibility: 'readers' } : i % 7 === 0 ? { visibility: 'editors' } : {}) }))
  ins('marker_kinds', { id: 'own-saint', builtin: 0, label: 'Святой человек', description: 'Своя метка архива', category: 'identity', color: 'amber', icon: 'star', sensitive: 0, hidden: 0, position: 1, updated_at: T0, scope: 'person' })
  ins('marker_kinds', { id: 'own-dacha', builtin: 0, label: 'Дача', description: '', category: 'Мои метки', color: 'moss', icon: 'home', image: 'data:image/svg+xml;base64,PHN2Zy8+', sensitive: 0, hidden: 0, position: 2, updated_at: T0, scope: 'person' })
  ins('marker_kinds', { id: 'lgbtq', builtin: 1, hidden: 1, updated_at: T0, scope: 'person' })
  ins('marker_kinds', { id: 'tie:conflict', builtin: 1, hidden: 1, updated_at: T0, scope: 'tie' })
  by.get('nik').push({ id: 'mk-own1', kind: 'own-saint', note: '', from: '', to: '', source: '', certainty: 'family' })
  by.get('ann').push({ id: 'mk-own2', kind: 'own-dacha', note: '', from: '', to: '', source: '', certainty: 'family' })
  for (const [k, list] of by) upd('persons', P[k], { markers: JSON.stringify(list) })
  return ids.length
})
await step('ties', async () => {
  if (!has('ties')) return 'n/a'
  const { TIES } = await load('lib/genogram-ties-catalogue.ts')
  const { addTie } = await load('lib/ops/ties.ts')
  const ids = Object.values(P)
  for (const [i, t] of TIES.entries()) {
    addTie(owner, { aId: ids[i % ids.length], bId: ids[(i + 3) % ids.length], kind: t.id,
      note: 'Связь ' + i, from: '1990', to: i % 2 ? '2000' : '', source: 'Письмо ' + i,
      certainty: 'family', visibility: i % 2 ? 'editors' : 'readers' })
  }
  return TIES.length
})
await step('extended-facts', () => {
  if (!has('places')) return 'n/a'
  people.updatePerson(owner, P.ann, { facts: [
    { id: 'school', kind: 'Учёба', date: '', place: 'Tokyo', note: 'Вечерняя школа', source: 'Дневник',
      fields: { grade: 'Восьмой класс' }, people: [{ personId: P.ser, name: 'Сергей', role: 'Ученик' }] },
    { id: 'again', kind: 'Учёба', date: '', place: 'Tokyo', note: 'Вечерняя школа', source: 'Другой дневник' },
  ] })
  return 2
})
await step('sync', () => {
  const pg = pageIds[0]
  ins('page_ydocs', { page_id: pg, epoch: 'epoch-1', state: Buffer.from([1, 2, 3, 4, 5, 6, 7, 8, 9]), json_hash: 'stale-hash', updated_at: T0 })
  ins('page_yupdates', { page_id: pg, epoch: 'epoch-1', update: Buffer.from([9, 8, 7]), user_id: 'u-editor', at: T0 })
  ins('sync_receipts', { id: 'rc-1', user_id: 'u-editor', at: Date.now(), result: '{"ok":true}', temp_id: 'tmp_1', real_id: pg })
  return 3
})

// ---- settings: the family, language, the assistant (old key copy), speech minutes, chart choices, statistics
await step('settings', () => {
  const month = new Date().toISOString().slice(0, 7)
  const S = { familyName: 'Соколовы', language: 'ru', dateFormat: 'dmy', agentProvider: 'openrouter', agentKey: 'v1.sealed-fake-old-key-1234', agentModel: 'anthropic/claude-haiku', assistantEnabled: '1', assistantForReaders: '0', agentAuto: '1', sttConfig: 'v1.sealed-fake-stt', [`sttUsage:${month}`]: JSON.stringify({ seconds: 540, dollars: 0.04, requests: 6 }), faceConfig: JSON.stringify({ enabled: true }), 'stats.id': 'anon-xyz', 'stats.choice': 'no', ownerEmailApplied: '1', chartLook: JSON.stringify({ round: 8 }), genogramSettings: JSON.stringify({ readersToo: ['lgbtq'], optIn: ['lgbtq', 'transgender'] }), keepPrivateDefault: '1' }
  for (const [key, value] of Object.entries(S)) ins('settings', { key, value })
  // aiKeys (1.7+) and the server's secret file
  ins('settings', { key: 'aiKeys', value: 'v1.sealed-fake-aikeys' })
  fs.writeFileSync(path.join(OUT, 'auth-secret'), 'invented-server-secret-for-the-test')
  fs.mkdirSync(path.join(OUT, 'backups', 'manual'), { recursive: true })
  fs.writeFileSync(path.join(OUT, 'backups', 'manual', 'note.txt'), 'a backup note the owner made')
  return Object.keys(S).length + 1
})

sqlite.pragma('wal_checkpoint(TRUNCATE)')
fs.writeFileSync(path.join(OUT, 'seed-log.json'), JSON.stringify({ tag: process.env.TAG, ...log, ids: P }, null, 1))
sqlite.close()
process.exit(0)
