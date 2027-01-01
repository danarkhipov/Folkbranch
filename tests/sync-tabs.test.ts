// Pages typed in several tabs, on two devices, through everything that can go wrong (tests/support/sim-walk.ts). A fixed set of
// walks here, with every seed that has ever broken; `pnpm test:tabs 5000` takes as many as asked, from a new seed, and prints
// the steps of the first that breaks. Another version is walked with FOLKBRANCH_SIM_ROOT, the folder it is in.
import path from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { bundleApp, type Device, drain, Tab, type World } from './support/sim-browser'
import type { Server } from './support/sim-server'
import { scene as told } from './support/sim-scene'
import { walk } from './support/sim-walk'

const root = path.resolve(process.env.FOLKBRANCH_SIM_ROOT ?? path.join(__dirname, '..'))
let code = ''
beforeAll(async () => { code = await bundleApp(root) })

const scene = (locks: boolean, play: Parameters<typeof told>[2], seed?: number, ready?: Parameters<typeof told>[4]) => told(code, locks, play, seed, ready)

describe('a page copy deleted under an open page, and begun again by another tab', () => {
  it('is written whole, not from where this tab had left it', () => scene(false, async ({ world, server, desk, tab, found }) => {
    const first = await tab()
    server.trouble = 500
    for (const w of ['w1x', 'w2x', 'w3x']) { first.type(w, 'body'); await world.pass(1000) }
    // Its connection is gone, so it does not hear of the deletion.
    first.frozen = true
    first.sleep()
    desk.idb.deleteDatabase('fb-page:anna:p1')
    server.trouble = null
    await world.pass(1000)
    await tab()
    server.offline(desk, true)
    first.frozen = false
    first.type('w4x', 'body')
    await world.pass(3000)
    first.kill()
    expect(found('w4x')).toEqual(['device'])
    expect(desk.pageCopies('anna')[0].text).toContain('w1x')
  }))
})

describe.each([['with Web Locks', true], ['on a plain http address, without them', false]])('two tabs of one browser, %s', (_name, locks) => {
  it('words a closed tab left in the copy are kept when the other one starts over from a restored archive', () => scene(locks, async ({ world, server, desk, tab, found }) => {
    server.save()
    const first = await tab(), second = await tab()
    server.offline(desk, true)
    // The first tab is in the background: it does not hear of what the second writes.
    second.type('w1x', 'body')
    await world.pass(1000)
    second.kill()
    expect(found('w1x')).toEqual(['device'])
    server.restore()
    server.offline(desk, false)
    await world.pass(60_000)
    expect(first.shown()).toContain('start')
    expect(found('w1x')).toEqual(['recovery'])
  }))
  it('and when the page itself is gone with the restore', () => scene(locks, async ({ world, server, desk, tab, found }) => {
    server.page('p2', 'start')
    const first = await tab('p2'), second = await tab('p2')
    server.offline(desk, true)
    second.type('w1x', 'body')
    await world.pass(1000)
    second.kill()
    server.archive++
    server.pages.delete('p2')
    server.offline(desk, false)
    await world.pass(60_000)
    expect(first.dead).toBe(false)
    expect(found('w1x')).toEqual(['recovery'])
  }))
  it('a tab that starts over does not take away what was typed since in the one that was quicker, wherever it was held up', { timeout: 60_000 }, async () => {
    const lost: number[] = []
    for (let held = 0; held < 150; held++) await scene(locks, async ({ world, server, desk, tab, found }) => {
      server.save()
      const quick = await tab(), late = await tab()
      server.restore()
      for (let i = 0; i < 4 + held % 10; i++) await world.step(1000)
      late.frozen = true
      await world.pass(30_000)
      expect(quick.shown()).toContain('start')
      server.offline(desk, true)
      quick.type('w1x', 'body')
      await world.pass(1000)
      quick.kill()
      expect(found('w1x')).toEqual(['device'])
      late.frozen = false
      await world.pass(60_000)
      // There, and known to be unsent: without that a sign-out takes it for a copy of the server's.
      if (!found('w1x').length || !late.app.index.sync.unsentPages('anna').length) lost.push(held)
    }, held)
    expect(lost).toEqual([])
  })
  it('a tab that hears late that it has emptied the copy leaves the marks of the other one, which types in the restored page by then', { timeout: 60_000 }, async () => {
    const lost: number[] = []
    for (let seed = 1; seed <= 60; seed++) await scene(locks, async ({ world, server, desk, tab, found }) => {
      server.save()
      const quick = await tab(), late = await tab()
      server.restore()
      for (let i = 0; i < 3000 && desk.pageCopies('anna')[0].text.trim(); i++) await world.step()
      late.frozen = true
      await world.pass(30_000)
      server.offline(desk, true)
      quick.type('w1x', 'body')
      await world.pass(1000)
      quick.kill()
      late.frozen = false
      const marks = () => ['epoch', 'dirty', 'owed'].map((m) => desk.data.get(`fb-page:anna:p1:${m}`)).join()
      const before = marks()
      // It may be closed at any of these steps; opening the page again, it would set them right.
      for (let i = 0; i < 40; i++) { await world.step(1000); if (marks() !== before) { lost.push(seed); break } }
      expect(found('w1x')).toEqual(['device'])
    }, seed)
    expect(lost).toEqual([])
  })
  it('three tabs: words typed in one that has not heard yet can be read, though another has emptied the copy under it', () => scene(locks, async ({ world, server, desk, tab, found }) => {
    server.save()
    const first = await tab(), second = await tab(), third = await tab()
    server.trouble = 500
    first.type('w1x', 'title')
    await world.pass(1000)
    first.frozen = second.frozen = true
    server.trouble = null
    server.restore()
    // The third keeps the words, empties the copy, and gets no further.
    while (found('w1x').join() !== 'recovery') await world.step()
    server.offline(desk, true)
    await world.pass(500)
    third.kill()
    expect(found('w1x')).toEqual(['recovery'])
    second.frozen = false
    second.type('w2x', 'body')
    await world.pass(1000)
    first.frozen = false
    first.type('w3x', 'title')
    await world.pass(1000)
    for (const t of [first, second]) t.kill()
    for (const word of ['w1x', 'w2x', 'w3x']) expect(found(word), word).not.toEqual([])
  }))
  it('words of a closed tab, read from the copy just as the line broke, are not taken for sent', { timeout: 60_000 }, async () => {
    const taken: number[] = []
    for (let seed = 1; seed <= 60; seed++) await scene(locks, async ({ world, server, desk, tab, found }) => {
      const first = await tab(), second = await tab()
      server.trouble = 500
      second.type('w1x', 'body')
      await world.pass(1000)
      second.kill()
      expect(found('w1x')).toEqual(['device'])
      server.trouble = null
      await world.pass(1000)
      world.slowDisk = 400
      first.type('w2x', 'body')
      // Its own word is answered for, and it begins to look through the copy; then there is no line any more.
      for (let i = 0; i < 2000 && !found('w2x').includes('server'); i++) await world.step()
      for (let i = 0; i < seed; i++) await world.step()
      server.offline(desk, true)
      await world.pass(60_000)
      if (server.text('p1').includes('w1x')) return
      let emptied = null as boolean | null
      void first.app.index.sync.emptySaved('fb-page:anna:p1').then((how: boolean) => { emptied = how })
      await world.pass(10_000)
      if (emptied !== false) taken.push(seed)
    }, seed)
    expect(taken).toEqual([])
  })
  it('a page with a title alone starts over too: the old title is not put into the restored one', () => scene(locks, async ({ world, server, desk }) => {
    server.page('p3', '')
    server.save()
    const first = new Tab(desk, 'anna', code, server)
    first.app.index.startSync('anna'); first.open('p3')
    await world.pass(3000)
    server.offline(desk, true)
    server.restore()
    server.offline(desk, false)
    await world.pass(60_000)
    expect(server.text('p3').trim()).toBe('Title')
  }))
})

describe('a page copy that v1.12.0 left', () => {
  /** With `word` typed there and not sent, or with everything sent. */
  const left = (word: string) => async ({ server, desk }: { server: Server; desk: Device }) => {
    const { doc, epoch } = server.pages.get('p1')!, state = Y.encodeStateAsUpdate(doc), typed = new Y.Doc()
    Y.applyUpdate(typed, state)
    if (word) typed.getText('title').insert(5, ` ${word}`)
    await desk.earlierCopy('anna', 'p1', epoch, word ? [state, Y.encodeStateAsUpdate(typed, Y.encodeStateVector(doc))] : [state], !!word)
  }
  const signOut = async (t: Tab, world: World) => { let over = false; void t.app.leaving.signOut('anna').then(() => { over = true }); await world.pass(30_000); expect(over || t.dead).toBe(true) }
  it.each([['had sent everything', ''], ['had words not sent', 'w8x']])('that %s: words typed now are not deleted at a sign-out, also when localStorage takes no mark of them', (_how, word) => scene(false, async ({ world, server, desk, tab, found }) => {
    desk.marksFull = true
    server.trouble = 500
    const page = await tab()
    page.type('w1x', 'body')
    await world.pass(3000)
    page.kill()
    expect(found('w1x')).toEqual(['device'])
    const other = new Tab(desk, 'anna', code, server)
    other.app.index.startSync('anna')
    await signOut(other, world)
    for (const w of ['w1x', word]) if (w) expect(found(w), w).toEqual(['device'])
  }, 7, left(word)))
  it('opened and only read: its unsent words go to the server, and a sign-out before that leaves them', () => scene(false, async ({ world, server, desk, tab, found }) => {
    server.trouble = 500
    const page = await tab()
    await signOut(page, world)
    expect(found('w8x')).toEqual(['device'])
    desk.session = 'anna'
    server.trouble = null
    new Tab(desk, 'anna', code, server).app.index.startSync('anna')
    await world.pass(60_000)
    expect(found('w8x')).toContain('server')
  }, 7, left('w8x')))
})

describe('words on the device that no mark speaks of', () => {
  it('are found and sent at the next start, without the page being opened', () => scene(false, async ({ world, server, desk, tab, found }) => {
    desk.marksFull = true
    const page = await tab()
    server.offline(desk, true)
    page.type('w1x', 'body')
    await world.pass(1000)
    page.kill()
    server.offline(desk, false)
    expect([...desk.data.keys()].filter((k) => /:(dirty|owed|synced)$/.test(k))).toEqual([])
    new Tab(desk, 'anna', code, server).app.index.startSync('anna')
    await world.pass(60_000)
    expect(found('w1x')).toContain('server')
  }))
})

describe('a disk that refuses', () => {
  it('is told of at once, so that the tab asks before it closes', () => scene(false, async ({ world, server, desk, tab }) => {
    const page = await tab()
    server.offline(desk, true)
    desk.diskFull = true
    page.type('w1x', 'body')
    await world.pass(1500)
    expect(page.app.index.sync.status.get()).toMatchObject({ durable: false, docs: 1 })
    desk.diskFull = false
    await world.pass(10_000)
    expect(page.app.index.sync.status.get()).toMatchObject({ durable: true, docs: 1 })
  }))
  it('while the page starts over in another state: the words stay in the tab, which says so, and go to the list once there is room', () => scene(false, async ({ world, server, desk, tab, found }) => {
    const first = await tab(), second = await tab()
    first.frozen = true
    server.restore()
    server.page('p1', 'start')
    server.hangUpAll(); server.hangUpAll(); server.hangUpAll()
    await world.pass(30_000)
    expect(second.shown()).toContain('start')
    desk.diskFull = true
    server.offline(desk, true)
    first.frozen = false
    first.type('w1x', 'body')
    await world.pass(20_000)
    expect(found('w1x')).toEqual([])
    expect(first.app.index.sync.status.get()).toMatchObject({ durable: false })
    desk.diskFull = false
    await world.pass(20_000)
    expect(found('w1x')).toEqual(['recovery'])
    server.offline(desk, false)
    await world.pass(20_000)
    expect(first.app.index.sync.status.get()).toMatchObject({ durable: true, docs: 0 })
  }))
})

describe('one tab', () => {
  it('a sign-out waits for a page that is gone but whose last words a slow disk has not taken yet, or says that they will be lost', { timeout: 60_000 }, async () => {
    const silent: number[] = []
    for (let seed = 1; seed <= 60; seed++) await scene(false, async ({ world, server, tab, found }) => {
      const page = await tab()
      // The page's store is busy when the words are typed: they wait behind what was asked of it before.
      world.slowDisk = 6000
      page.type('w1x', 'body')
      await world.step()
      page.type('w2x', 'body')
      server.remove('p1')
      while (server.lines.size) server.hangUpAll()
      for (let i = 0; i < 4000 && !page.view!.handle.doc.isDestroyed && page.view!.handle.phase() !== 'gone'; i++) await world.step()
      await world.pass(10_000 + 50 * seed)
      let lost = null as boolean | null
      void page.app.leaving.unsentAtSignOut('anna').then((q: { lost: boolean }) => { lost = q.lost; page.kill() })
      for (let i = 0; i < 4000 && lost === null; i++) await world.step()
      if (!lost && ['w1x', 'w2x'].some((w) => !found(w).length)) silent.push(seed)
    }, seed)
    expect(silent).toEqual([])
  })
  it('comes to rest when the mark of the copy names a state that neither the copy nor the server knows', () => scene(false, async ({ world, desk, tab, found }) => {
    const first = await tab()
    first.kill()
    desk.idb = new (desk.idb.constructor as new () => typeof desk.idb)()
    desk.data.set('fb-page:anna:p1:epoch', 'unknown')
    desk.data.set('fb-page:anna:p1:dirty', '1')
    const next = await tab()
    await world.pass(20_000)
    expect(next.handles.length).toBeLessThan(4)
    next.type('w1x', 'body')
    await world.pass(5000)
    await drain()
    expect(found('w1x')).toContain('server')
  }))
})

describe('every word typed is on the server, on the device or in the recovery list', () => {
  const from = Number(process.env.FOLKBRANCH_SIM_SEED ?? 1), count = Number(process.env.FOLKBRANCH_SIM_WALKS ?? 100)
  const said = (f: Awaited<ReturnType<typeof walk>>) => (f ? `seed ${f.seed}: ${f.what}\n  ${f.log.slice(-40).join('\n  ')}` : '')
  it(`through ${count} random walks`, { timeout: 30_000 + count * 2_000 }, async () => {
    for (let seed = from; seed < from + count; seed++) expect(said(await walk(code, seed))).toBe('')
  })
  // Each of these broke once, while this was written.
  it.each([140, 300, 704, 904, 1001, 1030, 1346, 1816, 2030, 2060, 2150, 2452, 3568, 3737, 4907, 7140, 7368, 7602, 8016, 8237, 8454, 25135, 30576, 33237, 34490, 500090, 500494, 501262])('through the walk of seed %i', { timeout: 30_000 }, async (seed) => { expect(said(await walk(code, seed))).toBe('') })
})
