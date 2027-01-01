// lib/device-data.ts: the one list of what the app keeps on a device, whose it is and what signing out does with it.
// The source scan below reads the name of every write to localStorage, sessionStorage, a cookie, IndexedDB and the
// cache out of the code; one that the list does not know fails here, so a new one cannot be forgotten.
import 'fake-indexeddb/auto'
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEVICE_DATA, ruleFor, type Store } from '../lib/device-data'

const root = path.resolve(__dirname, '..')

// ---------- the scan ----------

const parsed = new Map<string, ts.SourceFile>()
const read = (file: string) => parsed.get(file) ?? parsed.set(file, ts.createSourceFile(file, fs.readFileSync(path.join(root, file), 'utf8'), ts.ScriptTarget.Latest, true)).get(file)!

const sources = () => ['app', 'components', 'lib', 'hooks', 'public']
  .filter((dir) => fs.existsSync(path.join(root, dir)))
  .flatMap((dir) => (fs.readdirSync(path.join(root, dir), { recursive: true }) as string[]).map((f) => path.join(dir, f)))
  .filter((f) => (f.startsWith('public') ? f === path.join('public', 'sw.js') : /\.tsx?$/.test(f) && !f.endsWith('.d.ts')))

function walk(node: ts.Node, visit: (n: ts.Node) => void) { visit(node); node.forEachChild((c) => walk(c, visit)) }

type Declared = { file: string; node: ts.Expression | ts.FunctionDeclaration }

/** What `name` stands for where `at` uses it: the nearest declaration around it, or the one it is imported from. */
function declared(file: string, name: string, at: ts.Node): Declared | null {
  for (let scope: ts.Node | undefined = at; scope; scope = scope.parent) {
    if (ts.isFunctionLike(scope) && scope.parameters.some((p) => ts.isIdentifier(p.name) && p.name.text === name)) return null
    if (!ts.isBlock(scope) && !ts.isSourceFile(scope)) continue
    for (const s of scope.statements) {
      if (ts.isFunctionDeclaration(s) && s.name?.text === name) return { file, node: s }
      if (!ts.isVariableStatement(s)) continue
      const hit = s.declarationList.declarations.find((d) => ts.isIdentifier(d.name) && d.name.text === name)
      if (hit?.initializer) return { file, node: hit.initializer }
    }
  }
  for (const s of read(file).statements) {
    if (!ts.isImportDeclaration(s) || !s.importClause?.namedBindings || !ts.isNamedImports(s.importClause.namedBindings)) continue
    const hit = s.importClause.namedBindings.elements.find((e) => e.name.text === name)
    const from = (s.moduleSpecifier as ts.StringLiteral).text
    if (!hit || !/^[.@]/.test(from)) continue
    const base = from.startsWith('@/') ? from.slice(2) : path.join(path.dirname(file), from)
    const target = [`${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')].find((f) => fs.existsSync(path.join(root, f)))
    if (target) return declared(target, hit.propertyName?.text ?? name, read(target))
  }
  return null
}

/** The name an expression gives, with `*` for what is only known while the app runs; null when nothing of it is known. */
function nameOf(file: string, e: ts.Node, depth = 0): string[] | null {
  if (depth > 5) return null
  if (ts.isStringLiteralLike(e)) return [e.text]
  if (ts.isTemplateExpression(e)) {
    return e.templateSpans.reduce((heads, span) => {
      const inner = nameOf(file, span.expression, depth + 1) ?? ['*']
      return heads.flatMap((h) => inner.map((i) => h + i + span.literal.text))
    }, [e.head.text])
  }
  const called = ts.isCallExpression(e) && ts.isIdentifier(e.expression) ? e.expression.text : null
  const name = called ?? (ts.isIdentifier(e) ? e.text : null)
  if (!name) return null
  const found = declared(file, name, e)
  if (!found) return null
  const { file: f, node } = found
  const isFunction = ts.isFunctionDeclaration(node) || ts.isArrowFunction(node)
  if (!called) return isFunction ? null : nameOf(f, node, depth + 1)
  if (ts.isArrowFunction(node) && !ts.isBlock(node.body)) return nameOf(f, node.body, depth + 1)
  const ret = ((node as ts.FunctionDeclaration).body)?.statements.find(ts.isReturnStatement)?.expression
  return ret ? nameOf(f, ret, depth + 1) : null
}

// What takes a name: `[receiver.]method` and the store it writes to. `getItem` and its kin count on any receiver, as a
// store is handed around under other names (lib/autosave.ts).
const CALLS: [RegExp, Store][] = [
  [/(^|\.)sessionStorage\.(get|set|remove)Item$/, 'session'],
  [/\.(get|set|remove)Item$/, 'local'],
  [/^(readStored|writeStored|removeStored|storedValue|useStoredSize)$/, 'local'],
  [/(^|\.)(indexedDB|idb)\.(open|deleteDatabase)$/, 'idb'],
  [/^(indexedStore|pageStore)$/, 'idb'],
  [/(^|\.)caches\.open$/, 'cache'],
]

/** Calls whose name is a parameter or one found by listing: the wrapper itself, or clearing what is already there. */
const PASSED_ON = new Set([
  'lib/util/stored.ts key', 'components/panel-size.tsx key', 'lib/sync/store.ts name', 'lib/sync/page-store.ts name', 'lib/autosave.ts k', 'lib/autosave.ts place',
  'lib/sign-out.ts k', 'lib/sign-out.ts name', 'lib/smart/face-id.ts name', 'lib/smart/models.ts n', 'lib/smart/models.ts name', 'lib/sync/page-cache.ts key',
])

function scan() {
  const found: { file: string; store: Store; name: string }[] = []
  const unread: string[] = []
  const note = (file: string, store: Store, arg: ts.Node) => {
    const names = nameOf(file, arg)?.filter((n) => !n.startsWith('*'))
    if (names?.length) found.push(...names.map((name) => ({ file, store, name })))
    else if (!PASSED_ON.has(`${file} ${arg.getText()}`)) unread.push(`${file} ${arg.getText()}`)
  }
  for (const file of sources()) {
    walk(read(file), (n) => {
      if (ts.isCallExpression(n) || ts.isNewExpression(n)) {
        const callee = n.expression.getText().replace(/\?\./g, '.')
        const store = CALLS.find(([re]) => re.test(callee))?.[1]
        if (store && n.arguments?.length) note(file, store, n.arguments[0])
      }
      if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken && n.left.getText() === 'document.cookie') {
        for (const name of nameOf(file, n.right) ?? ['*']) found.push({ file, store: 'cookie', name: name.split('=')[0] })
      }
    })
  }
  return { found, unread }
}

describe('what the app keeps on a device', () => {
  it('is all in the list', () => {
    const { found, unread } = scan()
    expect(unread, 'a name the scan cannot read: build it from a literal in place, or add the call to PASSED_ON with the reason').toEqual([])
    const unknown = found.filter((f) => !ruleFor(f.store, f.name)).map((f) => `${f.store} ${f.name} (${f.file})`)
    expect([...new Set(unknown)], 'add it to DEVICE_DATA in lib/device-data.ts: whose it is and what signing out does').toEqual([])
    // The scan still sees the code: a change to how names are written must not empty it.
    for (const [store, name] of [['local', 'folkbranch-chats:*'], ['local', 'page-draft:*'], ['idb', 'folkbranch-sync:*'], ['idb', 'fb-page:*:*'], ['cache', 'folkbranch-models'], ['session', 'folkbranch.mapSpeed'], ['cookie', 'folkbranch-lang']]) {
      expect(found.some((f) => f.store === store && f.name === name), `${store} ${name}`).toBe(true)
    }
  })

  it('says why for what one account keeps after signing out', () => {
    for (const k of DEVICE_DATA) if (k.whose === 'account' && k.onSignOut === 'keep') expect(k.why, k.name).toBeTruthy()
  })
})


// ---------- signing out ----------

/** `Object.keys(localStorage)` lists what is stored, as a browser's does; `full` refuses every write. */
function browserStorage(entries: Record<string, string> = {}) {
  const data = new Map(Object.entries(entries))
  const s = {
    full: false,
    get length() { return data.size },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (k: string) => data.get(k) ?? null,
    setItem(k: string, v: string) { if (s.full) throw new DOMException('full', 'QuotaExceededError'); data.set(k, String(v)) },
    removeItem: (k: string) => void data.delete(k),
  }
  const proxy = new Proxy(s, {
    ownKeys: () => [...data.keys()],
    getOwnPropertyDescriptor: (_t, k) => (data.has(String(k)) ? { enumerable: true, configurable: true, value: data.get(String(k)) } : undefined),
  })
  return Object.assign(proxy, { data }) as unknown as Storage & { full: boolean; data: Map<string, string> }
}

const open = (name: string) => new Promise<void>((done, fail) => {
  const q = indexedDB.open(name)
  q.onsuccess = () => { q.result.close(); done() }
  q.onerror = () => fail(q.error)
})
const databases = async () => (await indexedDB.databases()).map((d) => d.name!).sort()
const draft = (user?: string) => JSON.stringify({ title: 'T', content: `typed by ${user ?? 'nobody'}`, base: 1, at: 1, ...(user ? { user } : {}) })

describe('signing out', () => {
  afterEach(async () => {
    vi.unstubAllGlobals()
    vi.resetModules()
    for (const name of await databases()) indexedDB.deleteDatabase(name)
  })

  it('removes only copies of what the server holds: nothing a person wrote', async () => {
    const stays = {
      'folkbranch-chats:u1': '[{"id":"c","messages":[]}]', 'folkbranch-chats:u2': '[]', 'folkbranch-model:u1': '{}', 'pages-last:p1': '{}', 'bars-hidden': '1',
      'folkbranch-sync-epoch:u1': 'e1', 'fb-page:u1:typed:epoch': '1', 'fb-page:u1:typed:dirty': '1', 'fb-page:u2:y:epoch': '1', 'page-draft:theirs': draft('u2'),
    }
    const storage = browserStorage({ ...stays, 'fb-page:u1:sent:epoch': '1', 'page-draft:mine': draft('u1'), 'page-draft:old': draft() })
    vi.stubGlobal('localStorage', storage)
    vi.stubGlobal('location', { href: '/' })
    vi.stubGlobal('fetch', async () => new Response('{}'))
    for (const name of ['folkbranch-sync:u1', 'fb-page:u1:sent', 'fb-page:u1:typed', 'fb-page:u1:left-behind', 'fb-page:u2:y', 'folkbranch-face-prints:u1', 'folkbranch-face-prints:u2', 'folkbranch-face-prints']) await open(name)
    const { signOut } = await import('../lib/sign-out')
    await signOut('u1')
    expect(await databases()).toEqual(['fb-page:u1:typed', 'fb-page:u2:y', 'folkbranch-face-prints:u2', 'folkbranch-sync:u1'])
    // The drafts moved under their author's name, the one from a version that named none included; every word is still here.
    const moved = ['kept-draft:u1:mine', 'kept-draft:u1:old']
    expect([...storage.data.keys()].sort()).toEqual([...Object.keys(stays), ...moved].sort())
    expect(storage.data.get('kept-draft:u1:old')).toContain('typed by nobody')
    expect(location.href).toBe('/login')
  })

  it('in a browser that cannot list its databases, a copy known only by its proof goes too', async () => {
    const storage = browserStorage({ 'fb-page:u1:sent:synced': '1' })
    vi.stubGlobal('localStorage', storage)
    vi.stubGlobal('location', { href: '/' })
    vi.stubGlobal('fetch', async () => new Response('{}'))
    await open('fb-page:u1:sent')
    const list = indexedDB.databases
    indexedDB.databases = undefined as never
    try {
      const { signOut } = await import('../lib/sign-out')
      await signOut('u1')
    } finally { indexedDB.databases = list }
    expect(await databases()).toEqual([])
    expect([...storage.data.keys()]).toEqual([])
  })

  it('offers a kept draft to its author alone, however long it waited and whoever else wrote on that page', async () => {
    const storage = browserStorage({ 'page-draft:p': draft('u1') })
    const { loadDraft, saveDraft, setAsideDrafts, ownDrafts } = await import('../lib/autosave')
    setAsideDrafts('u1', storage)
    expect(loadDraft('p', 'u2', storage)).toBeNull()
    saveDraft('p', { title: 'T', content: 'theirs', base: 1, user: 'u2' }, storage)
    expect(ownDrafts('u1', storage)).toBe(1)
    expect(loadDraft('p', 'u1', storage)?.content).toBe('typed by u1')
  })

  it('keeps what another account left in the page\'s place when a session ran out without a sign-out', async () => {
    const storage = browserStorage({ 'page-draft:p': draft('u1') })
    const { loadDraft, saveDraft } = await import('../lib/autosave')
    saveDraft('p', { title: 'T', content: 'theirs', base: 1, user: 'u2' }, storage)
    expect(loadDraft('p', 'u1', storage)?.content).toBe('typed by u1')
    // The other's text went to wait in turn, and comes back the same way.
    expect(loadDraft('p', 'u2', storage)?.content).toBe('theirs')
  })

  it('says truthfully what waits and what will be lost', async () => {
    const { signOutQuestions } = await import('../lib/sign-out')
    const as = (phrase: string) => phrase
    expect(signOutQuestions(as, { waiting: false, lost: false })).toEqual([])
    expect(signOutQuestions(as, { waiting: true, lost: false })).toEqual([expect.stringMatching(/stays on this device/)])
    expect(signOutQuestions(as, { waiting: true, lost: true })).toEqual([expect.stringMatching(/gone after you sign out/), expect.stringMatching(/stays on this device/)])
  })

  it('counts changes and drafts an earlier visit left, and text the browser would not keep', async () => {
    const storage = browserStorage()
    vi.stubGlobal('localStorage', storage)
    vi.stubGlobal('fetch', async () => { throw new TypeError('offline') })
    vi.stubGlobal('navigator', { onLine: false })
    const { unsentAtSignOut } = await import('../lib/sign-out')
    const { startSync } = await import('../lib/sync')
    const { indexedStore } = await import('../lib/sync/store')
    const { saveDraft } = await import('../lib/autosave')
    expect(await unsentAtSignOut('u9', 100)).toEqual({ waiting: false, lost: false })
    const store = indexedStore('folkbranch-sync:u9')
    await store.put('outbox', 'm1', { id: 'm1', schema: 2, entity: 'person', op: 'update', key: 'person:p', payload: { id: 'p' }, user: 'u9', at: 1 })
    await store.put('meta', 'schema', 2)
    startSync('u9')
    expect(await unsentAtSignOut('u9', 100)).toEqual({ waiting: true, lost: false })
    storage.full = true
    saveDraft('p', { title: 'T', content: 'only in memory', base: 1, user: 'u9' })
    expect(await unsentAtSignOut('u9', 100)).toEqual({ waiting: true, lost: true })
  })
})
