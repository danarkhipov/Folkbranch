// The server of the walk (sim-browser.ts): the routes a page edited together uses, as lib/api/routes/sync.ts answers them,
// with an archive that can be restored, pages that are deleted and brought back, and a network that loses, delays and refuses.
import * as Y from 'yjs'
import { Device, type Net, type Tab, textIn, type World } from './sim-browser'

type Any = any // eslint-disable-line @typescript-eslint/no-explicit-any -- what comes over the wire
const b64 = (u: Uint8Array) => Buffer.from(u).toString('base64')
const un64 = (s: string) => new Uint8Array(Buffer.from(s, 'base64'))
export const wordsIn = (text: string): string[] => text.match(/w\d+x/g) ?? []

export class Server implements Net {
  world: World
  archive = 1
  private made = 0
  pages = new Map<string, { epoch: string; doc: Y.Doc }>()
  /** Deleted, and in the history: an undo brings them back as they were. */
  history = new Map<string, { epoch: string; doc: Y.Doc }>()
  backup: { pages: Map<string, Uint8Array> } | null = null
  /** Instead of the server's answer, to everyone. */
  trouble: number | null = null
  /** Refused by role, by account. */
  demoted = new Set<string>()
  /** How often a request is lost on the way there, or its answer on the way back, or never ends. */
  loss = 0
  slow = 60
  lines = new Map<Any, { tab: Tab; page: string }>()
  /** The version it runs: this one, or an earlier one after a return to it. */
  build = 'sim'
  /** Changes of the outbox that came. */
  pushed: string[] = []
  /** Every word the archive has ever held. */
  seen = new Set<string>()
  constructor(world: World) { this.world = world }

  page(id: string, text: string) {
    const doc = new Y.Doc()
    doc.getText('title').insert(0, 'Title')
    if (text) { const p = new Y.XmlElement('paragraph'); p.insert(0, [new Y.XmlText(text)]); doc.getXmlFragment('blocks').insert(0, [p]) }
    this.pages.set(id, { epoch: `e${++this.made}`, doc })
  }
  private read = new WeakMap<Y.Doc, string>()
  private words(doc: Y.Doc) { let t = this.read.get(doc); if (t === undefined) this.read.set(doc, t = textIn(doc)); return t }
  text(id: string) { const p = this.pages.get(id); return p ? this.words(p.doc) : '' }
  everything() { return [...this.pages.values(), ...this.history.values()].map((p) => this.words(p.doc)).join('\n') }
  private cut(which = () => true) { for (const [line, at] of [...this.lines]) if (which()) { this.lines.delete(line); line.queue = []; this.world.later(() => { if (line.readyState === 2) return; line.readyState = 0; line.onerror?.(); this.world.later(() => this.listen(at.tab, line), 40, at.tab) }, this.world.random.int(300), at.tab) } }

  save() { this.backup = { pages: new Map([...this.pages].map(([id, p]) => [id, Y.encodeStateAsUpdate(p.doc)])) } }
  /** The archive as the backup had it: every page under a new epoch, everyone cut off. Returns the words that went. */
  restore() {
    if (!this.backup) return []
    const before = new Set(wordsIn(this.everything()))
    this.archive++
    this.history.clear(); this.pages.clear()
    for (const [id, state] of this.backup.pages) { const doc = new Y.Doc(); const was = new Y.Doc(); Y.applyUpdate(was, state)
      // Made again from its JSON: the same words, another state.
      doc.getText('title').insert(0, was.getText('title').toString())
      const texts = [...was.getXmlFragment('blocks').toString().matchAll(/<paragraph>([^<]*)<\/paragraph>/g)].map((m) => m[1])
      doc.getXmlFragment('blocks').insert(0, texts.map((t) => { const p = new Y.XmlElement('paragraph'); p.insert(0, [new Y.XmlText(t)]); return p }))
      this.pages.set(id, { epoch: `e${++this.made}`, doc }) }
    const now = new Set(wordsIn(this.everything()))
    this.cut()
    return [...before].filter((w) => !now.has(w))
  }
  remove(id: string) { const p = this.pages.get(id); if (p) { this.pages.delete(id); this.history.set(id, p) } }
  bringBack(id: string) { const p = this.history.get(id); if (p) { this.history.delete(id); this.pages.set(id, p) } }
  hangUpAll() { this.cut(() => this.world.random.chance(0.6)) }

  private refusal(tab: Tab): number | null {
    if (this.trouble) return this.trouble
    if (tab.device.session === null) return 401
    if (this.demoted.has(tab.device.session)) return 403
    return null
  }

  fetch(tab: Tab, url: string, init: Any): Promise<Response> {
    const { world } = this
    return new Promise((resolve, reject) => {
      const fail = () => world.later(() => reject(new TypeError('Failed to fetch')), world.random.int(this.slow), tab)
      init.signal?.addEventListener('abort', () => reject(init.signal.reason))
      if (tab.device.offline) return void fail()
      const luck = world.random.next()
      if (luck < this.loss) return void fail()
      // A connection that died in silence: no answer, ever.
      if (luck < this.loss * 1.5) return
      const lostAnswer = luck < this.loss * 2.5
      // On its way it no longer needs the tab.
      world.later(() => {
        const { status, body } = this.answer(tab, url, init)
        const text = JSON.stringify(body)
        if (lostAnswer) return void fail()
        world.later(() => resolve(new Response(text, { status, headers: { 'content-type': 'application/json' } })), world.random.int(this.slow), tab)
      }, world.random.int(this.slow))
    })
  }
  private answer(tab: Tab, url: string, init: Any): { status: number; body: unknown } {
    if (url.endsWith('/auth/sign-out')) { tab.device.session = null; return { status: 200, body: {} } }
    if (url.endsWith('/api/version')) return this.trouble ? { status: this.trouble, body: {} } : { status: 200, body: { build: this.build, protocol: 2, minClientProtocol: 1, maxClientProtocol: 2 } }
    const refused = this.refusal(tab)
    if (url.endsWith('/sync/config')) return refused && refused !== 403 ? { status: refused, body: {} } : { status: 200, body: { collab: true, epoch: `archive-${this.archive}` } }
    if (url.endsWith('/sync/push') && !refused) { const { mutations } = JSON.parse(init.body); this.pushed.push(...mutations.map((m: Any) => m.id)); return { status: 200, body: { epoch: `archive-${this.archive}`, results: mutations.map((m: Any) => ({ id: m.id, status: 'applied' })) } } }
    if (url.includes('/assistant/')) return { status: 200, body: [] }
    if (refused) return { status: refused, body: { error: 'refused' } }
    const id = /(?:sync\/doc|pages)\/([^/?]+)/.exec(url)?.[1]
    if (!id) return { status: 200, body: {} }
    const at = this.pages.get(id)
    if (!at) return { status: 404, body: { error: 'not found' } }
    if (!url.includes('sync/doc')) return { status: 200, body: { id, personId: 'someone', updatedAt: 1 } }
    const sent = JSON.parse(init.body)
    if (sent.update) {
      if (sent.epoch !== at.epoch) return { status: 409, body: { error: 'made again', code: 'restored' } }
      const before = Y.encodeStateVector(at.doc)
      Y.applyUpdate(at.doc, un64(sent.update))
      this.read.delete(at.doc)
      for (const w of wordsIn(textIn(at.doc))) this.seen.add(w)
      const news = Y.encodeStateAsUpdate(at.doc, before)
      for (const [line, l] of this.lines) if (l.page === id && !line.url.includes(encodeURIComponent(sent.client))) this.push(line, l.tab, 'update', { update: b64(news) })
    }
    return { status: 200, body: { ok: true, stateVector: b64(Y.encodeStateVector(at.doc)) } }
  }
  listen(tab: Tab, line: Any) {
    const { world } = this
    world.later(() => {
      if (line.readyState === 2) return
      const page = /sync\/doc\/([^?]+)/.exec(line.url)![1]
      // No line leaves an EventSource trying; an answer that is not a stream ends it.
      if (tab.device.offline || world.random.chance(this.loss)) { line.onerror?.(); world.later(() => this.listen(tab, line), 300, tab); return }
      const at = this.pages.get(page)
      if (this.refusal(tab) || !at) { line.readyState = 2; line.onerror?.(); return }
      const sv = un64(decodeURIComponent(/[?&]sv=([^&]*)/.exec(line.url)![1]))
      const init = { epoch: at.epoch, update: b64(Y.encodeStateAsUpdate(at.doc, sv)), stateVector: b64(Y.encodeStateVector(at.doc)) }
      this.lines.set(line, { tab, page })
      this.push(line, tab, 'init', init)
    }, world.random.int(this.slow), tab)
  }
  /** One line keeps its order, however slow. */
  private push(line: Any, tab: Tab, type: string, data: unknown) {
    const queue = (line.queue ??= [])
    queue.push([type, data])
    this.world.later(() => { const next = queue.shift(); if (!next || queue !== line.queue) return; const [t, d] = next; if (line.readyState === 2 || !this.lines.has(line)) return; if (t === 'init') line.readyState = 1; line.say(t, d) }, this.world.random.int(this.slow), tab)
  }
  gone(line: Any) { this.lines.delete(line) }
  offline(device: Device, yes: boolean) {
    device.offline = yes
    if (yes) for (const [line, at] of [...this.lines]) if (at.tab.device === device) { this.lines.delete(line); line.queue = []; this.world.later(() => { line.readyState = 0; line.onerror?.(); this.listen(at.tab, line) }, 5, at.tab) }
    for (const t of device.tabs) t.fire(yes ? 'offline' : 'online')
  }
}
