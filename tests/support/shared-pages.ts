// A browser with pages edited together, for the tests of lib/sync/doc-provider.ts: its localStorage, the line to a server
// that behaves as lib/api/routes/sync.ts does, and that server's own state, which a test restores, stops or takes away.
// IndexedDB is fake-indexeddb, so what is on the device is what y-indexeddb really wrote.
import { vi } from 'vitest'
import * as Y from 'yjs'
import { DOC_FRAGMENT, DOC_TITLE } from '../../lib/page-schema'

const b64 = (u: Uint8Array) => Buffer.from(u).toString('base64')
const un64 = (s: string) => new Uint8Array(Buffer.from(s, 'base64'))

/** `Object.keys(localStorage)` lists what is stored, as a browser's does; `full` refuses every write that needs room. */
export function browserStorage() {
  const data = new Map<string, string>()
  const s = {
    full: false,
    get length() { return data.size },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (k: string) => data.get(k) ?? null,
    setItem(k: string, v: string) { if (s.full) throw new DOMException('full', 'QuotaExceededError'); data.set(k, String(v)) },
    removeItem: (k: string) => void data.delete(k),
  }
  return new Proxy(s, {
    ownKeys: () => [...data.keys()],
    getOwnPropertyDescriptor: (_t, k) => (data.has(String(k)) ? { enumerable: true, configurable: true, value: data.get(String(k)) } : undefined),
  }) as unknown as Storage & { full: boolean }
}

/** Puts words into a page's document, as typing does. */
export function type(doc: Y.Doc, text: string, origin?: unknown) {
  doc.transact(() => {
    const fragment = doc.getXmlFragment(DOC_FRAGMENT)
    const p = new Y.XmlElement('paragraph')
    p.insert(0, [new Y.XmlText(text)])
    fragment.insert(fragment.length, [p])
  }, origin)
}
export const words = (doc: Y.Doc) => doc.getXmlFragment(DOC_FRAGMENT).toString()

interface Line { page: string; client: string; cut: () => void; die: () => void }

export function server() {
  const pages = new Map<string, { epoch: string; doc: Y.Doc; written: string }>()
  const lines = new Set<Line>()
  let made = 0
  const muted = new Set<string>()
  const isMuted = (client: string) => muted.has(client.split('-').at(-1)!)
  const s = {
    pages,
    archive: 'archive-1',
    /** Every question about a page, in order. */
    log: [] as string[],
    /** Instead of the server's answer: a status, `down` (no line), `silent` (no answer ever). */
    trouble: undefined as number | 'down' | 'silent' | undefined,
    /** Whether pages are edited together here at all. */
    collab: true,
    /** How long a write takes to reach the server, ms. */
    lag: 0,
    /** A page as it stands in the archive; with the same id, as a restored copy brings it back: under a new epoch. */
    page(id: string, text: string) {
      const doc = new Y.Doc()
      doc.getText(DOC_TITLE).insert(0, 'Life')
      type(doc, text)
      pages.set(id, { epoch: `epoch-${++made}`, doc, written: words(doc) })
      s.cut()
      return id
    },
    remove(id: string) { pages.delete(id); s.cut() },
    /** Every open line ends, as at a restart. */
    cut() { for (const l of [...lines]) l.cut() },
    /** The browser goes away, tabs and all, with nothing said or heard any more. */
    vanish() { for (const l of [...lines]) l.die(); s.trouble = 'silent' },
    /** The tab that made this document is closed without a word. */
    mute(client: number) { muted.add(String(client)); for (const l of [...lines]) if (l.client.endsWith(`-${client}`)) l.die() },
    listening: (id: string) => [...lines].filter((l) => l.page === id).length,
    asked: (id: string) => s.log.filter((l) => l.endsWith(` ${id}`)).length,
    text: (id: string) => words(pages.get(id)!.doc),
    written: (id: string) => pages.get(id)!.written,
  }
  class FakeEventSource {
    static CLOSED = 2
    readyState = 0
    onerror: (() => void) | null = null
    private line: Line
    private events = new EventTarget()
    addEventListener = this.events.addEventListener.bind(this.events)
    private url: string
    constructor(url: string) {
      this.url = url
      // A line that was cut tries again by itself, as a browser's does, until it is closed.
      this.line = { client: new URL(url, 'http://x').searchParams.get('client')!, page: decodeURIComponent(/sync\/doc\/([^?]+)/.exec(url)![1]), die: () => this.close(), cut: () => { lines.delete(this.line); this.readyState = 0; this.onerror?.(); this.ask(50) } }
      this.ask(1)
    }
    private ask(wait: number) {
      setTimeout(() => {
        if (this.readyState === 2 || s.trouble === 'silent' || isMuted(this.line.client)) return
        const { page } = this.line
        s.log.push(`listen ${page}`)
        if (s.trouble === 'down') { this.onerror?.(); this.ask(50); return }
        // An answer that is not a stream ends the line for good and says nothing of why.
        if (s.trouble || !s.collab || !pages.has(page)) { this.readyState = 2; this.onerror?.(); return }
        const at = pages.get(page)!
        this.readyState = 1
        lines.add(this.line)
        const sv = un64(new URL(this.url, 'http://x').searchParams.get('sv')!)
        this.events.dispatchEvent(new MessageEvent('init', { data: JSON.stringify({ epoch: at.epoch, update: b64(Y.encodeStateAsUpdate(at.doc, sv)), stateVector: b64(Y.encodeStateVector(at.doc)) }) }))
      }, wait)
    }
    close() { this.readyState = 2; lines.delete(this.line) }
  }
  const fetch = async (url: string, init?: RequestInit): Promise<Response> => {
    const json = (body: unknown, status = 200) => Response.json(body, { status })
    if (s.trouble === 'silent') return new Promise(() => {})
    if (s.trouble === 'down') throw new TypeError('Failed to fetch')
    if (s.trouble) return json({ error: 'trouble' }, s.trouble)
    if (url.endsWith('/sync/config')) return json({ collab: s.collab, epoch: s.archive })
    const id = decodeURIComponent(/(?:sync\/doc|pages)\/([^?]+)/.exec(url)?.[1] ?? '')
    if (init?.method !== 'POST') return pages.has(id) ? json({ id, personId: 'someone' }) : json({ error: 'not found' }, 404)
    const body = JSON.parse(String(init.body))
    if (isMuted(body.client)) return new Promise(() => {})
    if (body.update && s.lag) await new Promise((r) => setTimeout(r, s.lag))
    const at = s.collab ? pages.get(id) : undefined
    if (!at) return json({ error: 'not found' }, 404)
    if (body.update && body.epoch !== at.epoch) return json({ error: 'made again', code: 'restored' }, 409)
    if (body.update) { Y.applyUpdate(at.doc, un64(body.update)); s.log.push(`save ${id}`) }
    if (body.flush) { at.written = words(at.doc); s.log.push(`write ${id}`) }
    return json({ ok: true, stateVector: b64(Y.encodeStateVector(at.doc)) })
  }
  vi.stubGlobal('EventSource', FakeEventSource)
  vi.stubGlobal('fetch', fetch)
  return s
}
