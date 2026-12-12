// Archives made by the released versions themselves (scripts/make-archive-fixture.mjs), for the tests that open them with this code.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import Database from 'better-sqlite3'

export const FIXTURES = path.join(__dirname, 'fixtures/archives')
export interface FixtureManifest {
  tag: string
  size: 'small' | 'large'
  schemaMigrations: number
  counts: Record<string, number | null>
  ids: { persons: string[]; pages: string[]; media: string[]; stories: string[] }
  pageIcons: Record<string, number>
  iconChange: { pageId: string; historyId: string; before: string; after: string }
  mediaFiles: Record<string, string>
  contentSha256: string
}
export interface Fixture { tag: string; size: 'small' | 'large'; manifest: FixtureManifest; db: Buffer }

export const fixtureTags = () => fs.readdirSync(FIXTURES).filter((t) => /^v\d/.test(t)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))

export function readFixture(tag: string, size: 'small' | 'large'): Fixture | null {
  const dir = path.join(FIXTURES, tag)
  const file = size === 'small' ? 'family.db.gz' : 'large.db.gz'
  if (!fs.existsSync(path.join(dir, file))) return null
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, size === 'small' ? 'manifest.json' : 'large.manifest.json'), 'utf8')) as FixtureManifest
  return { tag, size, manifest, db: zlib.gunzipSync(fs.readFileSync(path.join(dir, file))) }
}

export const allFixtures = () => fixtureTags().flatMap((t) => (['small', 'large'] as const).map((s) => readFixture(t, s)).filter((f): f is Fixture => !!f))

/** A data folder holding the fixture exactly as the release left it: family.db and its photo files. */
export function dataFolderFor(f: Fixture, into?: string) {
  const dir = into ?? fs.mkdtempSync(path.join(os.tmpdir(), `fixture-${f.tag}-${f.size}-`))
  fs.mkdirSync(path.join(dir, 'media'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'family.db'), f.db)
  for (const [name, b64] of Object.entries(f.manifest.mediaFiles)) fs.writeFileSync(path.join(dir, 'media', name), Buffer.from(b64, 'base64'))
  return dir
}

export interface PageRow { id: string; person_id: string; parent_page_id: string | null; title: string; icon: string; position: number; content: string; updated_at: number }

/** The tree a list of page rows forms: what must stay the same through a migration, but for the icon and what the one-root rule moves. */
export function shapeOf(rows: PageRow[]) {
  rows = [...rows].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const byId = new Map(rows.map((r) => [r.id, r]))
  const depth = (r: PageRow): number => { let d = 0; for (let p = r.parent_page_id; p && byId.has(p) && d <= rows.length; p = byId.get(p)!.parent_page_id) d++; return d }
  // Children of each parent in the order the tree shows them: by position, ties by id (what the app's own sort does).
  const children: Record<string, string[]> = {}
  for (const r of [...rows].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))) (children[`${r.person_id}|${r.parent_page_id ?? ''}`] ??= []).push(r.id)
  return {
    pages: rows.map((r) => ({ ...r, depth: depth(r) })),
    children,
    roots: rows.filter((r) => !r.parent_page_id).map((r) => r.id).sort(),
    orphans: rows.filter((r) => r.parent_page_id && !byId.has(r.parent_page_id)).map((r) => r.id),
  }
}

/** Every page, plus the tree it forms. */
export function canonicalPages(sqlite: Database.Database) {
  return shapeOf(sqlite.prepare('select id, person_id, parent_page_id, title, icon, position, content, updated_at from pages order by id').all() as PageRow[])
}

/**
 * What the one-root migration must make of old rows, written out on its own here (not by the code under test): per person, the first
 * top-level page (no parent, or a parent that is not the person's page) by position then id stays the root, and every other top-level
 * page goes inside it, after the root's own pages, one position step apart, in the order it had. Nothing else changes.
 */
export function expectedSingleRoot(rows: PageRow[]): PageRow[] {
  const out = rows.map((r) => ({ ...r }))
  for (const mine of Map.groupBy(out, (r) => r.person_id).values()) {
    const ids = new Set(mine.map((r) => r.id))
    const tops = mine.filter((r) => !r.parent_page_id || !ids.has(r.parent_page_id)).sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
    if (tops.length < 2) continue
    const root = tops[0]
    let at = Math.max(root.position, ...mine.filter((r) => r.parent_page_id === root.id).map((r) => r.position)) + 1
    for (const r of tops.slice(1)) { r.parent_page_id = root.id; r.position = at++ }
  }
  return out
}
/** The tree the old rows must become. */
export const expectedShape = (c: ReturnType<typeof canonicalPages>) => shapeOf(expectedSingleRoot(c.pages.map(({ depth: _d, ...r }) => r)))
export const withoutIcon = (c: ReturnType<typeof canonicalPages>) => c.pages.map((p) => ({ ...p, icon: null }))

export const scalar = <T = unknown>(sqlite: Database.Database, sql: string) => sqlite.prepare(sql).pluck().get() as T
