// Runs INSIDE an extracted release (see make-archive-fixture.mjs): fills an archive using that release's own code, so the
// rows are exactly the ones that version writes. Env: TAG_DIR, OUT_DIR (becomes DATA_DIR), SIZE (small|large).
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'

const TAG_DIR = process.env.TAG_DIR
const OUT = process.env.OUT_DIR
const SIZE = process.env.SIZE === 'large' ? 'large' : 'small'
process.env.DATA_DIR = OUT
const load = (p) => import(path.join(TAG_DIR, p))
const { getDb } = await load('lib/db/index.ts')
const people = await load('lib/ops/people.ts')
const pages = await load('lib/ops/pages.ts')
const db = getDb()
const sqlite = db.$client

let seed = SIZE === 'large' ? 20260101 : 7
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const pick = (a) => a[Math.floor(rnd() * a.length)]
const owner = { userId: 'fixture-owner', name: 'Fixture Owner', role: 'owner', personId: null }

// What this version's picker offered, and what a page written by an agent or an import could hold.
const picker = ['📖', '🎖️', '✉️', '📜', '🏠', '📷', '🎓', '⚓', '🌾', '🛠️', '❤️', '🗺️']
const others = ['🧵', '📚', '📄', '🔧', '🏭', '📓', '🦄', '👨‍👩‍👧', '🏳️‍🌈', '<b>x</b>', 'plain text', '🇷🇺', '❤', '✉']
const icons = ['', '', ...picker, ...picker, ...others]

const scripts = ['Plain English title', 'Биография и воспоминания', '家族の歴史 と 記録', 'سيرة العائلة', 'Ünïcödé Çafé ñ', 'Αρχείο οικογένειας', 'משפחה וזיכרונות', 'Title with emoji 🎖️ inside 🌾', 'Заметка «в кавычках» — тире', '']
const paraTexts = ['Родился в деревне под Костромой, строил дома по всему уезду.', 'He moved to the city in 1923 and worked at the mill.', '祖父は1931年に東京へ移った。', 'وُلد في القرية عام ١٩٠٢', 'A line with an emoji 🧵 and a flag 🇷🇺 and a family 👨‍👩‍👧 in the text.', 'Σχολείο και δουλειά', 'ילד בכפר קטן']
const text = (s, styles = {}) => ({ type: 'text', text: s, styles })

function blocks(personIds, mediaIds, size) {
  const out = []
  const n = size === 'empty' ? 0 : size === 'huge' ? 260 : 1 + Math.floor(rnd() * 6)
  for (let i = 0; i < n; i++) {
    const k = Math.floor(rnd() * 11)
    const t = pick(paraTexts)
    if (k === 0) out.push({ id: `b${i}`, type: 'heading', props: { level: 1 + Math.floor(rnd() * 3) }, content: [text(t)], children: [] })
    else if (k === 1) out.push({ id: `b${i}`, type: 'bulletListItem', props: {}, content: [text(t)], children: [{ id: `b${i}c`, type: 'bulletListItem', props: {}, content: [text('nested ' + t)], children: [] }] })
    else if (k === 2) out.push({ id: `b${i}`, type: 'numberedListItem', props: {}, content: [text(t)], children: [] })
    else if (k === 3) out.push({ id: `b${i}`, type: 'quote', props: {}, content: [text(t, { italic: true })], children: [] })
    else if (k === 4 && mediaIds.length) out.push({ id: `b${i}`, type: 'image', props: { url: `/api/media/${pick(mediaIds)}`, caption: 'Фото / Photo 📷' }, children: [] })
    else if (k === 5) out.push({ id: `b${i}`, type: 'paragraph', props: {}, content: [text('См. '), { type: 'mention', props: { personId: pick(personIds), label: 'Родственник' } }, text(' и '), { type: 'link', href: 'https://example.org/archive?a=1&b=2', content: [text('ссылка', { bold: true })] }], children: [] })
    else if (k === 6) out.push({ id: `b${i}`, type: 'paragraph', props: {}, content: [text(t), text(' '), { type: 'unverified', props: {} }], children: [] })
    else if (k === 7) out.push({ id: `b${i}`, type: 'paragraph', props: {}, content: [text(t), { type: 'citation', props: { sourceId: 'src-1', label: 'Метрическая книга' } }, { type: 'tag', props: { name: 'война' } }], children: [] })
    else if (k === 8) out.push({ id: `b${i}`, type: 'checkListItem', props: { checked: rnd() > 0.5 }, content: [text(t)], children: [] })
    else out.push({ id: `b${i}`, type: 'paragraph', props: {}, content: [text(size === 'huge' ? t.repeat(3) : t)], children: [] })
  }
  return out
}

// People
const names = [['Сергей', 'Соколов'], ['Мария', 'Соколова'], ['Николай', 'Соколов'], ['Анна', 'Иванова'], ['Yuki', 'Tanaka'], ['Omar', 'Haddad'], ['Ioanna', 'Papas'], ['David', 'Levi'], ['Maria', 'Gomez'], ['Hans', 'Müller'], ['Olga', 'Petrova'], ['Pavel', 'Petrov'], ['Elena', 'Smirnova'], ['Ivan', 'Smirnov'], ['Kim', 'Lee']]
const count = SIZE === 'large' ? 15 : 3
const ids = []
for (let i = 0; i < count; i++) {
  const [g, s] = names[i]
  const rel = i === 0 ? undefined : { type: i % 2 ? 'son' : 'daughter', to: ids[Math.floor((i - 1) / 2)] }
  const p = people.createPerson(owner, { givenName: g, surname: s, birthDate: String(1850 + i * 8), deathDate: i % 3 === 0 ? String(1920 + i * 6) : '' }, rel)
  ids.push(p.id)
}

// Photos: a row and a file each, written the way the tag's own table wants them.
const mediaIds = []
const files = {}
const nm = SIZE === 'large' ? 6 : 2
for (let i = 0; i < nm; i++) {
  const id = `fixture-photo-${i}`
  const filename = `${id}.jpg`
  const bytes = Buffer.from(`not a real photo ${i}`)
  fs.writeFileSync(path.join(OUT, 'media', filename), bytes)
  files[filename] = bytes.toString('base64')
  const cols = sqlite.prepare('pragma table_info(media)').all()
  const row = Object.fromEntries(cols.filter((c) => c.notnull && c.dflt_value === null).map((c) => [c.name, /int|real/i.test(c.type) ? 0 : '']))
  Object.assign(row, { id, filename, mime: 'image/jpeg', ...(cols.some((c) => c.name === 'original_name') ? { original_name: `IMG_${i}.jpg` } : {}), ...(cols.some((c) => c.name === 'size') ? { size: bytes.length } : {}), ...(cols.some((c) => c.name === 'created_at') ? { created_at: 1600000000000 + i } : {}) })
  sqlite.prepare(`insert into media (${Object.keys(row).join(',')}) values (${Object.keys(row).map(() => '?').join(',')})`).run(...Object.values(row))
  mediaIds.push(id)
}

// A story, where this version has stories (a row, written by hand: the table is the same for every version that has it).
if (sqlite.prepare("select 1 from sqlite_master where name = 'stories'").get()) {
  const cols = sqlite.prepare('pragma table_info(stories)').all()
  const row = Object.fromEntries(cols.filter((c) => c.notnull && c.dflt_value === null).map((c) => [c.name, /int|real/i.test(c.type) ? 0 : '']))
  Object.assign(row, { id: 'fixture-story', ...(cols.some((c) => c.name === 'body') ? { body: 'Рассказ бабушки / Grandma\'s story 🧵' } : {}), ...(cols.some((c) => c.name === 'title') ? { title: 'Рассказ' } : {}), ...(cols.some((c) => c.name === 'created_at') ? { created_at: 1600000000000 } : {}) })
  sqlite.prepare(`insert into stories (${Object.keys(row).join(',')}) values (${Object.keys(row).map(() => '?').join(',')})`).run(...Object.values(row))
  if (sqlite.prepare("select 1 from sqlite_master where name = 'story_people'").get()) {
    const sc = sqlite.prepare('pragma table_info(story_people)').all()
    const sp = Object.fromEntries(sc.filter((c) => c.notnull && c.dflt_value === null).map((c) => [c.name, /int|real/i.test(c.type) ? 0 : '']))
    Object.assign(sp, { id: 'fixture-sp', story_id: 'fixture-story', person_id: ids[0], role: 'about' })
    sqlite.prepare(`insert into story_people (${Object.keys(sp).join(',')}) values (${Object.keys(sp).map(() => '?').join(',')})`).run(...Object.values(sp))
  }
}

// A conversation with the assistant, where this version keeps them in the archive (1.13.0 on), for an account of its own.
if (sqlite.prepare("select 1 from sqlite_master where name = 'assistant_chats'").get()) {
  sqlite.prepare("insert or ignore into user (id, name, email, email_verified, role, created_at, updated_at) values ('fixture-user', 'Fixture', 'fixture@invite.invalid', 0, 'reader', 1600000000000, 1600000000000)").run()
  sqlite.prepare("insert into assistant_chats (user_id, id, title, messages, created_at, updated_at) values ('fixture-user', 'fixture-chat', 'Кто это? / Who is this?', ?, 1600000000000, 1600000000000)").run(JSON.stringify([{ id: 'm1', role: 'user', parts: [{ type: 'text', text: 'Кто это? / Who is this? 🧵' }] }]))
}

// Pages: a tree per person made with the version's own createPage; sibling order is then set explicitly through updatePage.
const perPerson = SIZE === 'large' ? 30 : 4
const MAXDEPTH = SIZE === 'large' ? 8 : 2
let clock = 1600000000000
let firstId = ''
for (const [pi, personId] of ids.entries()) {
  const made = [] // { id, depth }
  const total = SIZE === 'large' ? perPerson + (pi % 5) : (pi === 0 ? 6 : 3)
  for (let i = 0; i < total; i++) {
    let parent = null
    let depth = 0
    if (made.length) {
      // The first pages make one deep chain, the rest hang anywhere that is not too deep.
      const choices = SIZE === 'large' && i <= MAXDEPTH && pi % 2 === 0 ? [made[made.length - 1]] : made.filter((m) => m.depth < MAXDEPTH)
      if (rnd() > 0.2 && choices.length) { const c = pick(choices); parent = c.id; depth = c.depth + 1 }
    }
    const longTitle = SIZE === 'large' && rnd() < 0.05 ? 'Очень длинное название '.repeat(12) : pick(scripts)
    const size = SIZE === 'large' && pi === 1 && i === 1 ? 'huge' : SIZE === 'large' && rnd() < 0.08 ? 'empty' : 'normal'
    const page = pages.createPage(owner, { personId, title: i === 0 ? 'Биография' : longTitle, icon: i === 0 ? '📖' : pick(icons), parentPageId: parent, content: blocks(ids, mediaIds, size) })
    if (pi === 0 && i === 0) firstId = page.id
    made.push({ id: page.id, depth, parent })
  }
  // Explicit sibling order: a shuffled position per page among its siblings (some fractional, as a drag leaves them).
  const groups = Map.groupBy(made, (m) => m.parent ?? '')
  for (const g of groups.values()) {
    const order = g.map((m, i) => ({ m, k: rnd() + i })).sort((a, b) => a.k - b.k)
    order.forEach(({ m }, i) => pages.updatePage(owner, m.id, { position: (i + 1) * 10 + (rnd() < 0.2 ? 5.5 : 0) }))
  }
}
// A change of icon, as the picker made it: its history entry holds the emoji, and undoing it must still work after the move.
pages.updatePage(owner, firstId, { icon: '🎖️' })
const iconChange = { pageId: firstId, historyId: sqlite.prepare('select id from history order by at desc, rowid desc limit 1').get().id, before: '📖', after: '🎖️' }
// Deterministic stamps: the clock must not decide what the fixture says.
const rows = sqlite.prepare('select id from pages order by id').all()
const stamp = sqlite.prepare('update pages set updated_at = ? where id = ?')
rows.forEach((r, i) => stamp.run(clock + i * 1000, r.id))

sqlite.pragma('wal_checkpoint(TRUNCATE)')
sqlite.pragma('journal_mode = DELETE')
const q = (s) => sqlite.prepare(s).all()
const count1 = (t) => (sqlite.prepare("select 1 from sqlite_master where name = ?").get(t) ? sqlite.prepare(`select count(*) c from ${t}`).get().c : null)
const manifest = {
  tag: process.env.TAG,
  size: SIZE,
  schemaMigrations: sqlite.prepare('select count(*) c from __drizzle_migrations').get().c,
  counts: Object.fromEntries(['persons', 'parent_child', 'unions', 'pages', 'media', 'stories', 'story_people', 'history'].map((t) => [t, count1(t)])),
  ids: { persons: q('select id from persons order by id').map((r) => r.id), pages: q('select id from pages order by id').map((r) => r.id), media: q('select id from media order by id').map((r) => r.id), stories: sqlite.prepare("select 1 from sqlite_master where name = 'stories'").get() ? q('select id from stories order by id').map((r) => r.id) : [] },
  pageIcons: Object.fromEntries(q('select icon, count(*) c from pages group by icon').map((r) => [r.icon, r.c])),
  iconChange,
  mediaFiles: files,
  contentSha256: createHash('sha256').update(JSON.stringify(q('select id, content from pages order by id'))).digest('hex'),
}
fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 1))
sqlite.close()
process.exit(0)
