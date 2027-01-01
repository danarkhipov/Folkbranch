// One walk: people type, close, reload and lose tabs, lines and disks in a random order, while the archive is restored and
// pages come and go; and after every step the one rule is asked: each word anybody typed is on the server, on the device it
// was typed on, or in that account's recovery list, and nobody sees another account's unsent words.
import * as Y from 'yjs'
import { Device, drain, seeded, Tab, World } from './sim-browser'
import { Server, wordsIn } from './sim-server'

type Any = any // eslint-disable-line @typescript-eslint/no-explicit-any -- the page handles of a bundle
/** `kept`: it has been seen on the device; nothing excuses it from then on. `since`: the page it was typed into said that it is in this tab alone. */
interface Word { word: string; user: string; device: Device; tab: Tab | null; page: string; at: number; where: 'body' | 'title'; since: number; kept?: boolean; slow: number }
export interface Failure { seed: number; what: string; log: string[] }

const USERS = ['anna', 'boris'], PAGES = ['p1', 'p2']

export async function walk(code: string | ((random: number) => string), seed: number, steps = 90): Promise<Failure | null> {
  const random = seeded(seed), world = new World(random), server = new Server(world)
  const pick = typeof code === 'string' ? () => code : () => code(random.next())
  const log: string[] = [], words = new Map<string, Word>(), typedBy = new Map<string, string>(), banned = new Set<string>()
  let made = 0, failed = null as string | null, restores = 0
  const say = (s: string) => log.push(`${world.now - 1_800_000_000_000}ms ${s}`)
  const devices = [new Device(world, 'desk', random.chance(0.5)), new Device(world, 'phone', random.chance(0.5))]
  const [desk] = devices
  const name = (t: Tab) => `${t.device.name}#${t.user[0]}${tabIds.get(t)}`
  const tabIds = new Map<Tab, number>()

  const lost = (why: string) => {
    if (failed) return
    asked = []
    const server_ = new Set<string>(wordsIn(server.everything()))
    for (const w of words.values()) {
      if (server_.has(w.word)) continue
      // Seen in a store that somebody is still writing into, it may be taken back with the rest of that step.
      if (!w.kept && onDevice(w.device, w.user).includes(w.word) && !w.device.tabs.some((t) => t.writing())) w.kept = true
      if (!w.since && !w.kept && w.tab && !w.tab.dead && w.tab.saysUnkept().includes(w.page)) w.since = 1
      if (!w.since && w.device.tabs.some((t) => t.user === w.user && holds(t, w))) continue
      if (onDevice(w.device, w.user).includes(w.word)) { w.since = 0; continue }
      if (w.device.tabs.some((t) => t.user === w.user && holds(t, w))) continue
      // Typed on a full disk, or into a page that said it is not kept: the person was told that it lives in that tab only.
      if (w.since) { words.delete(w.word); continue }
      failed = `${w.word} (${w.where} of ${w.page}, ${w.user} on ${w.device.name}) is nowhere, after ${why}`
      return
    }
    for (const t of devices.flatMap((d) => d.tabs)) for (const w of wordsIn(t.shown() ?? '')) if (typedBy.get(w) !== t.user && !server.seen.has(w)) { failed = `${t.user} sees ${w}, which ${typedBy.get(w)} has not saved, after ${why}`; return }
    for (const id of PAGES) {
      const here = wordsIn(server.text(id))
      const twice = here.find((w, i) => here.indexOf(w) !== i)
      if (twice) failed = `${twice} is on ${id} twice, after ${why}`
      const back = here.find((w) => banned.has(w))
      if (back) failed = `${back}, typed before the restore, came back into ${id} by itself, after ${why}`
    }
  }
  /** Whether a living tab holds the word: on its screen, in a page it closed and is still sending, or on its way to the disk from one it has let go. */
  const holds = (t: Tab, w: Word) => {
    const current = [t.view?.handle, ...(closing.get(t) ?? [])]
    return t.handles.some((h) => (current.includes(h) || t.writing()) && read(h).includes(w.word))
  }
  const read = (h: Any) => { try { return `${h.doc.getText('title')}\n${h.doc.getXmlFragment('blocks')}` } catch { return '' } }
  const closing = new Map<Tab, Any[]>()
  let asked: { device: Device; user: string; text: string }[] = []
  /** Asked once a step. */
  const onDevice = (device: Device, user: string) => {
    let a = asked.find((x) => x.device === device && x.user === user)
    if (!a) asked.push(a = { device, user, text: `${device.pageCopies(user).map((c) => c.text).join('\n')}\n${device.recovery(user)}` })
    return a.text
  }

  const newTab = (device: Device) => {
    const t = new Tab(device, device.session!, pick(), server)
    tabIds.set(t, tabIds.size + 1)
    t.app.index.startSync(t.user)
    say(`${name(t)} is opened`)
    return t
  }
  /**
   * What a tab had only begun to write goes with it (a word has two seconds and twenty steps of the disk to get there), and a person told that the
   * page is not kept knows. Only the page whose write was cut off, and never a word that had reached the disk.
   */
  const excuse = (t: Tab) => {
    for (const w of [...words.values()]) if (w.tab === t && !w.kept && (w.device.diskFull || w.since || t.wasWriting.has(`fb-page:${w.user}:${w.page}`) || (world.diskBehind() && world.now - w.at < 30_000) || (t.frozenAt ?? world.now) - w.at < 2000 + 20 * Math.max(world.slowDisk, w.slow))) {
      const kept = w.device.pageCopies(w.user).some((c) => c.text.includes(w.word)) || w.device.recovery(w.user).includes(w.word) || server.everything().includes(w.word)
      if (!kept) words.delete(w.word)
    }
  }
  const tabs = () => devices.flatMap((d) => d.tabs)

  const actions: [number, string, () => void | Promise<void>][] = [
    [16, 'type', () => { const t = random.pick(tabs().filter((x) => x.shown() !== null && !x.leaving && !x.frozen) as Tab[]); if (!t) return
      const word = `w${++made}x`, where = random.chance(0.3) ? 'title' as const : 'body' as const
      typedBy.set(word, t.user)
      if (t.type(word, where)) { words.set(word, { word, user: t.user, device: t.device, tab: t, page: t.view!.page, at: world.now, where, since: t.device.diskFull ? 1 : 0, slow: world.slowDisk }); say(`${name(t)} types ${word} in the ${where} of ${t.view!.page}`) } }],
    [7, 'open', () => { const d = random.pick(devices.filter((x) => x.session)); if (!d) return
      const free = d.tabs.filter((t) => !t.view && t.user === d.session)
      const t = free.length && random.chance(0.6) ? random.pick(free) : d.tabs.length < 3 ? newTab(d) : null
      if (!t) return
      const page = random.chance(0.75) ? 'p1' : 'p2'
      say(`${name(t)} opens ${page}`); t.open(page) }],
    [5, 'close', () => { const t = random.pick(tabs().filter((x) => x.view)); if (!t) return; say(`${name(t)} closes ${t.view!.page}`); closing.set(t, [...(closing.get(t) ?? []), t.view!.handle]); t.close() }],
    [7, 'kill', () => { const t = random.pick(tabs()); if (!t) return; say(`${name(t)} is gone without a word`); t.kill(); excuse(t) }],
    [5, 'line', () => { const d = random.pick(devices); say(`${d.name} is ${d.offline ? 'online' : 'offline'}`); server.offline(d, !d.offline) }],
    [3, 'trouble', () => { server.trouble = server.trouble ? null : random.pick([500, 503, 404, 502]); if (server.trouble === 404) server.trouble = 500; say(`the server answers ${server.trouble ?? 'again'}`) }],
    [2, 'role', () => { const u = random.pick(USERS); if (server.demoted.delete(u)) say(`${u} may edit again`); else { server.demoted.add(u); say(`${u} may not edit`) } }],
    [2, 'cut', () => { say('lines are cut'); server.hangUpAll() }],
    [3, 'loss', () => { server.loss = server.loss ? 0 : 0.2; say(`requests are ${server.loss ? '' : 'no longer '}lost`) }],
    [3, 'disk', () => { const d = random.pick(devices); d.diskFull = !d.diskFull
      if (d.diskFull) for (const w of words.values()) if (w.device === d && !w.kept && !d.pageCopies(w.user).some((c) => c.text.includes(w.word))) w.since = 1
      say(`${d.name}'s disk is ${d.diskFull ? 'full' : 'free'}`) }],
    [2, 'room', () => { const d = random.pick(devices); d.room = d.room === Infinity ? random.pick([100, 400, 900]) : Infinity; say(`${d.name} takes ${d.room === Infinity ? 'any record' : `records up to ${d.room}`}`) }],
    [2, 'flaky', () => { const d = random.pick(devices); d.flaky = !d.flaky; say(`${d.name} ${d.flaky ? 'gives up' : 'no longer gives up'} transactions`) }],
    [3, 'freeze', () => { const t = random.pick(tabs()); if (t) { t.frozen = !t.frozen; t.frozenAt = t.frozen ? world.now : null; say(`${name(t)} is ${t.frozen ? 'put to rest in the background' : 'looked at again'}`); if (!t.frozen) t.fire('focus') } }],
    [1, 'marks', () => { const d = random.pick(devices); d.marksFull = !d.marksFull; say(`${d.name}'s localStorage is ${d.marksFull ? 'full' : 'free'}`) }],
    [2, 'slow', () => { world.slowDisk = world.slowDisk ? 0 : random.pick([20, 200, 1500]); say(`a step of a disk takes up to ${world.slowDisk} ms`) }],
    [2, 'sleep', () => { const t = random.pick(tabs()); if (t) { say(`${name(t)} sleeps and loses its stores`); t.sleep() } }],
    [2, 'focus', () => { const t = random.pick(tabs()); if (t) t.fire('focus') }],
    [2, 'backup', () => { server.save(); say('a copy of the archive is made') }],
    [4, 'restore', () => { if (!server.backup || restores > 2) return; restores++
      for (const w of server.restore()) { banned.add(w); words.delete(w) }
      // Typed before it and not in the copy: kept where it is, and never put into the restored text by itself.
      const now = new Set(wordsIn(server.everything()))
      for (const w of typedBy.keys()) if (!now.has(w)) banned.add(w)
      say('the archive is restored') }],
    [3, 'delete', () => { const id = random.pick(PAGES); if (server.pages.has(id)) { server.remove(id); say(`${id} is deleted`) } else { server.bringBack(id); say(`${id} is brought back`) } }],
    [2, 'sign out', async () => { const t = random.pick(tabs().filter((x) => x.user === x.device.session && !x.leaving && !x.frozen)); if (!t) return
      say(`${name(t)} signs out`)
      t.leaving = true
      void t.app.leaving.unsentAtSignOut(t.user).then((q: { lost: boolean }) => {
        // The question says that some of it will be gone.
        if (q.lost) for (const w of words.values()) if (w.tab === t && !w.kept && t.saysUnkept(true).includes(w.page)) w.since = 1
        return t.app.leaving.signOut(t.user)
      }).catch(() => { t.leaving = false }) }],
    [4, 'sign in', () => { const d = random.pick(devices); if (d.session && !random.chance(0.2)) return; if (d.session) for (const t of [...d.tabs]) { t.kill(); excuse(t) }
      d.session = random.pick(USERS); say(`${d.name} is signed in by ${d.session}`) }],
  ]
  // Every other walk has nothing wrong with the device itself: what breaks there is the tabs' own doing.
  if (seed % 2) for (const a of actions) if (['disk', 'room', 'flaky', 'marks', 'sleep'].includes(a[1])) a[0] = 0
  const total = actions.reduce((n, a) => n + a[0], 0)

  try {
    for (const id of PAGES) server.page(id, 'start')
    server.save()
    for (const d of devices) d.session = 'anna'
    // A localStorage that is full mostly was so before.
    if (seed % 2 === 0) for (const d of devices) d.marksFull = random.chance(0.25)
    // Some begin the day the server was updated: with the pages v1.12.0 kept, and words it had not sent.
    for (const d of devices) for (const id of PAGES) if (random.chance(0.25)) {
      const at = server.pages.get(id)!, state = Y.encodeStateAsUpdate(at.doc), word = random.chance(0.5) ? `w${++made}x` : ''
      const updates = [state]
      if (word) {
        const doc = new Y.Doc()
        Y.applyUpdate(doc, state)
        const before = Y.encodeStateVector(doc)
        doc.getText('title').insert(doc.getText('title').length, ` ${word}`)
        updates.push(Y.encodeStateAsUpdate(doc, before))
        typedBy.set(word, 'anna')
        words.set(word, { word, user: 'anna', device: d, tab: null, page: id, at: world.now, where: 'title', since: 0, kept: true, slow: 0 })
      }
      await d.earlierCopy('anna', id, at.epoch, updates, !!word)
      say(`${d.name} has ${id} from v1.12.0${word ? `, with ${word} not sent` : ''}`)
    }
    world.start()
    newTab(desk).open('p1')
    for (let i = 0; i < steps && !failed; i++) {
      let r = random.int(total)
      const [, what, act] = actions.find((a) => a[0] > 0 && (r -= a[0]) < 0)!
      await act()
      await drain()
      lost(what)
      // Mostly a moment later, sometimes long after, sometimes between two steps of the same thing.
      const between = random.next()
      if (between < 0.35) for (let k = random.int(12); k > 0 && !failed; k--) { await world.step(50); lost(what) }
      else await world.pass(between < 0.85 ? random.int(400) : random.int(20_000), () => lost(what))
    }
    if (failed) return { seed, what: failed, log }
    // Everything works again: nothing may stay where nobody finds it.
    say('everything works again')
    Object.assign(server, { trouble: null, loss: 0 }); server.demoted.clear(); world.slowDisk = 0
    // Mostly nobody brings a deleted page back: what was typed there has to be in the recovery list without anyone opening it.
    if (random.chance(0.3)) for (const id of PAGES) server.bringBack(id)
    for (const d of devices) { d.diskFull = d.marksFull = d.flaky = false; d.room = Infinity; for (const t of d.tabs) t.frozen = false; if (d.offline) server.offline(d, false) }
    for (const user of USERS) {
      for (const d of devices) for (const t of [...d.tabs]) if (t.user !== user || t.leaving || random.chance(0.5)) { t.kill(); excuse(t) }
      // A sign-out that was on its way arrives before the next person signs in.
      await world.pass(200, () => lost('the end'))
      for (const d of devices) d.session = user
      const homeless = () => { const there = new Set(wordsIn(server.everything())); return [...words.values()].find((w) => w.user === user && !w.since && !there.has(w.word) && !w.device.recovery(user).includes(w.word)) }
      // First the app alone, as after a reload: it has to find by itself what is not sent. Then every page is opened.
      for (const d of devices) newTab(d)
      await drain()
      await world.pass(60_000, () => lost('the end'))
      for (const t of tabs()) t.fire('focus')
      await world.pass(40_000, () => lost('the end'))
      if (failed) return { seed, what: failed, log }
      const hidden = homeless()
      if (hidden) return { seed, what: `${hidden.word} (${hidden.where} of ${hidden.page}, ${user} on ${hidden.device.name}) is on the device, and the app does not know of it until the page is opened`, log }
      for (const id of PAGES) server.bringBack(id)
      for (const d of devices) for (const id of PAGES) newTab(d).open(id)
      await drain()
      await world.pass(60_000, () => lost('the end'))
      // Whoever was refused and may write again is tried anew when the window is looked at.
      for (const t of tabs()) t.fire('focus')
      await world.pass(60_000, () => lost('the end'))
      if (failed) return { seed, what: failed, log }
      const w = homeless()
      if (w) return { seed, what: `${w.word} (${w.where} of ${w.page}, ${user} on ${w.device.name}) is stuck on the device: neither sent nor in the recovery list`, log }
    }
    return null
  } catch (e) {
    return { seed, what: (e as Error).stack ?? String(e), log }
  } finally {
    for (const d of devices) for (const t of [...d.tabs]) t.kill()
    await world.stop()
  }
}
