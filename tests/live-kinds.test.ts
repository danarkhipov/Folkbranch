// Open tabs refresh for every kind of data (lib/live-kinds.ts). This fails when a query key is read by the app and no
// kind refreshes it, and when a write outside the history names no kind.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { CHANGE_KINDS, keysFor, LOCAL, REFRESH, type ChangeKind } from '../lib/live-kinds'
import { qk } from '../lib/query-keys'
import { setSetting } from '../lib/ops/app-config'
import { TABLE_KIND, TRACKED } from '../lib/ops/core'

const root = join(__dirname, '..')
const files = (dir: string): string[] => readdirSync(join(root, dir), { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? files(`${dir}/${e.name}`) : /\.tsx?$/.test(e.name) ? [`${dir}/${e.name}`] : [])
const source = (file: string) => readFileSync(join(root, file), 'utf8')

const refreshed = new Set(Object.values(REFRESH).flat().map((key) => key[0]))

describe('every query key', () => {
  const named = Object.values(qk).map((key) => (typeof key === 'function' ? (key as (...a: string[]) => readonly unknown[])('a', 'b') : key)[0] as string)
  const literal = [...files('components'), ...files('lib'), ...files('app')].flatMap((f) => [...source(f).matchAll(/queryKey:\s*\[\s*['"]([\w-]+)['"]/g)].map((m) => m[1]))
  it('is refreshed by some kind of change, or says why none does', () => {
    expect([...new Set([...named, ...literal])].filter((k) => !refreshed.has(k) && !LOCAL[k])).toEqual([])
    expect(Object.keys(LOCAL).filter((k) => refreshed.has(k))).toEqual([])
  })
})

// Written outside `mutate`, and the kind that write names; null: nothing on a screen changes by itself.
const DIRECT: Record<string, ChangeKind | null> = {
  user: 'access', session: 'access', invites: 'access', apiTokens: 'access', shareLinks: 'access', storyRequests: 'stories', proposals: 'proposals', views: 'views', pages: 'pages',
  // The line of a change, written with the change itself.
  history: null,
  // The shared editor's own state; the page's text is saved through `mutate`.
  pageYupdates: null, pageYdocs: null,
  // The server's record of which offline edits it has taken.
  syncReceipts: null,
  // One account's conversations with the assistant: the tab that writes one is the one that shows it, and asks for the list when opened.
  assistantChats: null,
}
// Functions that write without naming the kind, and why no tab misses it. By file, function and table.
const QUIET: Record<string, string> = {
  'lib/ops/share.ts openShare shareLinks': 'how many times a link was opened',
  'lib/ops/tokens.ts actorFromToken apiTokens': 'when a token was last used',
}

/** Each write straight to a table: which, and the whole of the top-level function it stands in. */
function writes(file: string) {
  const code = source(file)
  const alias = new Map([...code.matchAll(/const (\w+) = schema\.(\w+)/g)].map((m) => [m[1], m[2]]))
  // A top-level declaration begins at the edge of the page, and so does the next one.
  const starts = [...code.matchAll(/^(?:export )?(?:default )?(?:async )?(?:function\*? |const |class |let )(\{? ?\w+)|^on\w+\(/gm)].map((m) => ({ at: m.index, name: m[1] ?? m[0] }))
  return [...code.matchAll(/\.(?:insert|update|delete)\(\s*(schema\.\w+|\w+)\s*\)/g)].flatMap((m) => {
    const table = m[1].startsWith('schema.') ? m[1].slice(7) : alias.get(m[1])
    const i = starts.findLastIndex((s) => s.at <= m.index)
    // What a comment says is not said to any tab.
    return table ? [{ table, fn: starts[i]?.name ?? '', body: code.slice(starts[i]?.at ?? 0, starts[i + 1]?.at).replace(/^\s*(\/\/|\*|\/\*).*$/gm, '') }] : []
  })
}

describe('every write', () => {
  const written = [...files('lib'), ...files('app')]
    // The database's own upkeep and migrations, and the demo's seeding, run before anyone is connected.
    .filter((f) => !/^lib\/(db\/|demo|browser-demo)/.test(f))
    .flatMap((f) => writes(f).map((w) => ({ ...w, file: f })))
  it('to a tracked table through the history carries its kind', () => {
    expect(Object.keys(TRACKED).filter((t) => !CHANGE_KINDS.includes(TABLE_KIND[t as keyof typeof TRACKED]))).toEqual([])
  })
  it('that goes past it names a kind, or is listed as showing nowhere', () => {
    expect(written.length).toBeGreaterThan(15)
    const missing = written.filter(({ file, table, body }) => {
      if (table === 'settings') return file !== 'lib/ops/app-config.ts'
      if (!(table in DIRECT)) return true
      const kind = DIRECT[table]
      // By the function that writes, not somewhere in its file.
      return !!kind && !new RegExp(`announceChange\\([^)]*'${kind}'`).test(body)
    }).map(({ file, fn, table }) => `${file} ${fn} ${table}`)
    expect([...new Set(missing)].sort()).toEqual(Object.keys(QUIET).sort())
  })
})

describe('what a page reads again', () => {
  const roots = (kinds?: unknown[] | null) => keysFor(kinds).map((k) => k[0])
  it('only what the kinds named touch', () => {
    expect(roots(['places'])).toEqual(['history', 'places', 'repositories', 'place-guesses'])
    expect(roots(['contacts'])).toContain('contacts')
  })
  it('everything when the server names nothing, or a kind this page has never heard of', () => {
    const all = roots()
    expect(all.length).toBeGreaterThan(30)
    expect([roots(null), roots([]), roots(['family', 'from-a-newer-version'])]).toEqual([all, all, all])
  })
})

describe('the message', () => {
  it('carries the kinds of a burst and nothing else', async () => {
    vi.useFakeTimers()
    const live = await import('../lib/live')
    const sent: string[] = []
    const client = { id: 'c', userId: 'u', name: 'U', focusId: null, canSee: () => true, seesAccounts: true, send: (t: string) => void sent.push(t), close: () => {} }
    live.join(client)
    const changes = () => sent.filter((t) => t.startsWith('event: change')).map((t) => JSON.parse(t.split('data: ')[1]))
    live.announceChange('family')
    live.announceChange(['places', 'family'])
    vi.advanceTimersByTime(500)
    expect(changes()).toEqual([{ kinds: ['family', 'places'] }])
    // What the server counts for itself (here, the assistant's unasked edits) is no news to a page; a setting is.
    const { unaskedIn } = await import('../lib/agent/unasked')
    unaskedIn('u', []).spend()
    vi.advanceTimersByTime(500)
    expect(changes()).toHaveLength(1)
    setSetting('familyName', 'New name')
    vi.advanceTimersByTime(500)
    expect(changes().splice(1)).toEqual([{ kinds: ['settings'] }])
    // A change of no named kind means everything, whatever it travels with.
    live.announceChange('family')
    live.announceChange([])
    live.announceChange('pages')
    vi.advanceTimersByTime(500)
    expect(changes().at(-1)).toEqual({ kinds: [] })
    live.leave(client)
    vi.useRealTimers()
  })
})
