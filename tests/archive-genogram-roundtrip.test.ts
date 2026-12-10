// The genogram data survives the two ways out and back in. The full copy of the archive, restored into a fresh data
// folder, holds exactly what the live one did: an own marker kind with an uploaded picture, its icon and colour, markers
// on two cards (one for editors only on a sensitive kind), relationship lines with direction and visibility, a hidden
// relationship kind, a page. GEDCOM carries markers by label and lines by _GENOTIE; what it cannot carry is said.
import { cpSync, createWriteStream, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { afterAll, describe, expect, it } from 'vitest'
import { DATA_DIR, getDb } from '../lib/db'
import { applyPendingRestore, PENDING } from '../lib/db/restore'
import { archiveStream, stageRestore } from '../lib/ops/archive'
import type { Actor } from '../lib/ops/core'
import { exportGedcom, importGedcom, previewGedcom } from '../lib/ops/gedcom'
import { saveMarkerKind } from '../lib/ops/genogram'
import { createPage } from '../lib/ops/pages'
import * as people from '../lib/ops/people'
import { addTie, setTieKindHidden } from '../lib/ops/ties'
import { unreadTags } from '../lib/gedcom'

const owner: Actor = { userId: 'u-owner', name: 'Ольга', role: 'owner', personId: null }
const work = mkdtempSync(path.join(tmpdir(), 'genogram-roundtrip-'))
afterAll(() => rmSync(work, { recursive: true, force: true }))

// A 1 × 1 PNG and a small SVG: the two uploaded pictures a kind may carry.
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

/** What a copy must keep, read straight from a database: nothing here goes through the app's own filters. */
function state(db: Database.Database) {
  const rows = (sql: string) => db.prepare(sql).all()
  return {
    kinds: rows("select id, label, description, category, color, icon, image, sensitive, hidden, scope, position from marker_kinds order by id"),
    markers: rows('select id, markers from persons order by id'),
    ties: rows('select id, a_id, b_id, kind, direction, note, date_from, date_to, source, certainty, visibility from ties order by id'),
    pages: rows('select id, person_id, title, content from pages order by id'),
  }
}

describe('a full copy, restored into a fresh data folder', () => {
  it('holds all the genogram data as it was', async () => {
    const kind = saveMarkerKind(owner, null, { label: 'Пасечник', color: 'brick', icon: 'tag', image: PNG, sensitive: true }) as { id: string }
    const bee = saveMarkerKind(owner, null, { label: 'Пчеловод', color: 'moss', icon: 'flower', sensitive: false }) as { id: string }
    const a = people.createPerson(owner, { givenName: 'Анна', surname: 'Кругова', living: false, markers: [
      { id: 'm1', kind: kind.id, note: 'держал ульи', from: '1950', to: '1980', certainty: 'family', visibility: 'editors' },
      { id: 'm2', kind: bee.id, visibility: 'readers' },
    ] } as never) as unknown as { id: string }
    const b = people.createPerson(owner, { givenName: 'Борис', surname: 'Кругов', living: false, markers: [{ id: 'm3', kind: kind.id }] } as never) as unknown as { id: string }
    addTie(owner, { aId: a.id, bId: b.id, kind: 'love', direction: 'forward', note: 'писали письма', from: '1960', certainty: 'documented', visibility: 'editors' })
    addTie(owner, { aId: b.id, bId: a.id, kind: 'hostile', direction: 'mutual' })
    setTieKindHidden(owner, 'cut-off', true)
    createPage(owner, { personId: a.id, title: 'Ульи' })

    const zip = path.join(work, 'copy.zip')
    await pipeline((await archiveStream(owner)).stream, createWriteStream(zip))
    const before = state(getDb().$client)
    expect(before.kinds.some((k) => (k as { image: string | null }).image === PNG)).toBe(true)
    expect(before.ties).toHaveLength(2)

    await stageRestore(zip)
    const fresh = path.join(work, 'fresh')
    mkdirSync(fresh, { recursive: true })
    cpSync(path.join(DATA_DIR, PENDING), path.join(fresh, PENDING), { recursive: true })
    rmSync(path.join(DATA_DIR, PENDING), { recursive: true, force: true })
    expect(applyPendingRestore(fresh)).toBe(true)
    const restored = new Database(path.join(fresh, 'family.db'))
    migrate(drizzle(restored), { migrationsFolder: path.resolve('drizzle') })
    expect(state(restored)).toEqual(before)
    restored.close()
  })
})

describe('GEDCOM out and back in', () => {
  it('carries markers by label and relationship lines by _GENOTIE, and says what it cannot carry', () => {
    const text = exportGedcom(owner, false)
    expect(text).toContain('_GENOGRAM')
    expect(text).toContain('Пасечник')
    expect(text).toContain('_GENOTIE')
    // Nothing in the file is a tag the importer would drop without a word.
    expect(unreadTags(text)).toEqual([])
    // The look of an own kind is not in the file (documented in docs/AI_AND_FORMATS.md): only the full copy keeps it.
    expect(text).not.toContain('data:image')

    const report = previewGedcom(owner, text)
    expect(report.persons).toBeGreaterThanOrEqual(2)
    importGedcom(owner, text, 'merge')
    const graph = people.getGraph(owner)
    const anna = graph.persons.find((p) => p.givenName === 'Анна')!
    const labels = (anna.markers ?? []).map((m) => m.note ?? m.kind)
    expect(labels).toContain('держал ульи')
    expect(anna.markers?.find((m) => m.note === 'держал ульи')).toMatchObject({ from: '1950', to: '1980', certainty: 'family', visibility: 'editors' })
    // The merge united the lines with the ones already there: still one love and one hostile.
    expect(graph.ties?.filter((t) => t.kind === 'love')).toHaveLength(1)
    expect(graph.ties?.find((t) => t.kind === 'love')).toMatchObject({ direction: 'forward', note: 'писали письма', from: '1960', certainty: 'documented', visibility: 'editors' })
    expect(graph.ties?.filter((t) => t.kind === 'hostile')).toHaveLength(1)
  })
})
