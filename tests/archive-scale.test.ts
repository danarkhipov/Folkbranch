// Opt in with FOLKBRANCH_SCALE=1. The test database contains metadata, not 100,000 image files.
import { expect, it } from 'vitest'
import { getDb } from '../lib/db'
import { layoutFamily } from '../lib/graph/layout'
import { RELATIVES } from '../lib/ops/agent-tools/relatives'
import { getGraph } from '../lib/ops/people'
import { canSeeMedia, listAllMedia, listPersonMedia } from '../lib/ops/media'
import { searchArchive } from '../lib/ops/search'
import { listPages } from '../lib/ops/pages'
import { owner, reader } from './fixture-family'
import { randomFamily } from './layout-quality'

it.runIf(process.env.FOLKBRANCH_SCALE === '1')('opens a large tree and browses an archive of 100,000 photos and 100,000 pages', () => {
  function time<T>(name: string, run: () => T) {
    const start = performance.now()
    const value = run()
    console.log(name, Math.round(performance.now() - start), 'ms')
    return value
  }
  const graph = randomFamily(5, 1000)
  const layout = time('layout', () => layoutFamily(graph))
  expect(layout.cards.size).toBe(1000)
  const db = getDb().$client
  const content = JSON.stringify([{ type: 'paragraph', content: [{ type: 'text', text: 'A family story. '.repeat(100) }] }])
  const page = db.prepare('INSERT INTO pages(id,person_id,content) VALUES(?,?,?)')
  const photo = db.prepare("INSERT INTO media(id,filename,mime,created_at) VALUES(?,?,'image/jpeg',?)")
  const tag = db.prepare('INSERT INTO media_tags(id,media_id,person_id) VALUES(?,?,?)')
  db.transaction(() => {
    db.exec("WITH RECURSIVE n(i) AS (VALUES(0) UNION ALL SELECT i+1 FROM n WHERE i<999) INSERT INTO persons(id,living) SELECT 'p'||i,0 FROM n")
    for (let i = 0; i < 100_000; i++) {
      const id = String(i), person = 'p' + Math.floor(i / 100)
      page.run(id, person, content)
      photo.run(id, id + '.jpg', i)
      tag.run(id, id, person)
    }
  })()
  const pages = time('page headings', () => listPages(reader, 'p999'))
  expect(pages).toHaveLength(100)
  expect(pages[0]).not.toHaveProperty('content')
  const photos = time('person gallery', () => listPersonMedia(reader, 'p999'))
  expect(photos).toHaveLength(100)
  expect(time('100 access checks', () => photos.every((m) => canSeeMedia(reader, m.id)))).toBe(true)
  db.exec("UPDATE media SET caption='oldestphotocaption' WHERE id='0'")
  const all = time('photos for search', () => listAllMedia(owner, 100_000))
  expect(all).toHaveLength(100_000)
  expect(all[0].tags[0].personId).toBe('p999')
  expect(all.at(-1)!.tags[0].personId).toBe('p0')
  const hit = time('cold archive search', () => searchArchive(owner, 'oldestphotocaption'))
  expect(hit.results[0]).toMatchObject({ kind: 'photo', id: '0', personId: 'p0' })
  expect(time('warm archive search', () => searchArchive(owner, 'oldestphotocaption'))).toEqual(hit)
}, 60_000)

it.runIf(process.env.FOLKBRANCH_SCALE === '1')('counts overlaps and statistics on 10,000 people, half of them in one town, within a second each', () => {
  const db = getDb().$client
  const person = db.prepare('insert into persons(id,sex,birth_year,death_year,living,birth_place) values(?,?,?,?,0,?)')
  const union = db.prepare("insert into unions(id,a_id,b_id,kind) values(?,?,?,'marriage')")
  db.transaction(() => {
    for (let i = 0; i < 10_000; i++) person.run(`s${i}`, i % 2 ? 'M' : 'F', 1800 + (i % 180), 1860 + (i % 180), i % 2 ? 'Onetown' : `Village${i % 700}`)
    for (let i = 0; i + 1 < 10_000; i += 2) union.run(`su${i}`, `s${i}`, `s${i + 1}`)
  })()
  getGraph(owner)
  for (const [name, run] of [['find_overlaps', () => RELATIVES.find_overlaps.run(owner, { limit: 20 })], ['get_statistics', () => RELATIVES.get_statistics.run(owner, { by: 'decade', limit: 40 })]] as const) {
    const start = performance.now()
    run()
    const ms = Math.round(performance.now() - start)
    console.log(name, ms, 'ms')
    expect(ms, name).toBeLessThan(1000)
  }
}, 60_000)
