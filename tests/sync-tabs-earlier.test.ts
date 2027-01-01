// A browser with tabs of the release before this one: left open beside the new ones after an update, or opened after a return to
// it. The other version is the code of its tag, taken from git; a copy of the repository without tags skips this.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { bundleApp, drain, Tab as TabClass, type Tab } from './support/sim-browser'
import { scene as told } from './support/sim-scene'

const TAG = 'v1.12.0', root = path.join(__dirname, '..')
const known = (() => { try { execFileSync('git', ['rev-parse', '-q', '--verify', `${TAG}^{commit}`], { cwd: root, stdio: 'pipe' }); return true } catch { return false } })()
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'earlier-'))
afterAll(() => fs.rmSync(folder, { recursive: true, force: true }))
let now = '', earlier = ''
beforeAll(async () => {
  if (!known) return
  const tar = execFileSync('git', ['archive', TAG, 'lib', 'components', 'package.json'], { cwd: root, maxBuffer: 1 << 28 })
  execFileSync('tar', ['x', '-C', folder], { input: tar })
  ;[now, earlier] = [await bundleApp(root), await bundleApp(folder)]
})
const scene = (play: Parameters<typeof told>[2]) => told(now, false, play)
/** A change of a card, as the app makes it. */
const change = (t: Tab) => void t.app.index.sync.mutate('person', 'update', { id: 'someone', patch: { givenName: 'Anna' } }, { key: 'person:someone' }).catch(() => {})
const waiting = (t: Tab): number => t.app.index.sync.status.get().pending

describe.skipIf(!known)(`beside ${TAG}`, () => {
  it('a tab of it left open after the update stops writing, in either order, and keeps what is typed in it', () => scene(async ({ world, server, desk, tab, found }) => {
    for (const oldFirst of [true, false]) {
      const one = await tab('p1', oldFirst ? earlier : now), two = await tab('p1', oldFirst ? now : earlier)
      const old = oldFirst ? one : two, fresh = oldFirst ? two : one
      const word = oldFirst ? 'w1x' : 'w2x'
      old.type(word, 'body')
      await world.pass(10_000)
      expect(found(word)).toEqual(['device'])
      fresh.type(`${word.slice(0, 2)}9x`, 'body')
      await world.pass(10_000)
      expect(found(`${word.slice(0, 2)}9x`)).toContain('server')
      // Reloaded, as its notice asks: the new version sends it.
      old.kill()
      await tab('p1', now)
      await world.pass(20_000)
      expect(found(word)).toContain('server')
      for (const t of [...desk.tabs]) t.kill()
    }
    expect(server.text('p1').match(/w\dx/g)!.length).toBe(2)
  }))
})

describe.skipIf(!known)(`the server while tabs of both are open`, () => {
  /** What an earlier tab says in its banner. */
  const stopped = async (t: Tab, world: { pass: (ms: number) => Promise<void> }, found: (w: string) => string[], word: string) => { t.type(word, 'body'); await world.pass(10_000); return !found(word).includes('server') }
  it('restarts: the earlier tab is stopped within seconds of the server being back', () => scene(async ({ world, server, tab, found }) => {
    const old = await tab('p1', earlier)
    server.trouble = 503
    // The new one opens from the device while the server is away.
    const t = new TabClass(old.device, 'anna', now, server); t.app.index.startSync('anna')
    old.type('w1x', 'body')
    await world.pass(20_000)
    expect(found('w1x')).toEqual(['device'])
    server.trouble = null
    await world.pass(5000)
    expect(await stopped(old, world, found, 'w2x')).toBe(true)
  }))
  it('is the earlier version again: a tab of the new one left open does not stop the right ones', () => scene(async ({ world, server, tab, found }) => {
    const left = await tab()
    expect(left.shown()).toContain('start')
    server.build = 'earlier'
    const right = await tab('p1', earlier)
    expect(await stopped(right, world, found, 'w1x')).toBe(false)
    right.kill()
    expect(await stopped(await tab('p1', earlier), world, found, 'w2x')).toBe(false)
  }))
})

describe.skipIf(!known)(`back to ${TAG}`, () => {
  it('what waited in the new version is sent by the earlier one: changes of cards, and text of a page', () => scene(async ({ world, server, desk, tab, found }) => {
    const before = await tab()
    server.offline(desk, true)
    before.type('w1x', 'body'); before.type('w2x', 'title')
    change(before)
    await world.pass(3000)
    expect([found('w1x'), found('w2x'), waiting(before)]).toEqual([['device'], ['device'], 2])
    before.kill()
    server.offline(desk, false)
    const after = await tab('p1', earlier)
    await world.pass(30_000)
    await drain()
    expect(found('w1x')).toContain('server')
    expect(found('w2x')).toContain('server')
    expect(server.pushed).toHaveLength(1)
    expect(waiting(after)).toBe(0)
    // And it goes on working there, and again in the new version after the next update.
    after.type('w3x', 'body')
    await world.pass(5000)
    after.kill()
    const again = await tab()
    await world.pass(10_000)
    expect(found('w3x')).toContain('server')
    expect(again.shown()).toContain('w3x')
    expect(server.text('p1').match(/w\dx/g)!.sort()).toEqual(['w1x', 'w2x', 'w3x'])
  }))
})
