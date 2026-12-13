import { describe, expect, it, vi } from 'vitest'
import { checkForUpdate, compareVersions, DEFAULT_UPDATE_URL, parseVersion, siteLinks, updateUrl } from '../lib/site-version'

describe('comparing versions', () => {
  it('orders numbers, not text: 1.10.0 is newer than 1.9.0', () => {
    expect(compareVersions('1.10.0', '1.9.0')).toBe(1)
    expect(compareVersions('1.9.0', '1.10.0')).toBe(-1)
    expect(compareVersions('2.0.0', '1.99.99')).toBe(1)
    expect(compareVersions('1.9.1', '1.9.0')).toBe(1)
  })
  it('is 0 for the same version, whatever "v" or +build says', () => {
    expect(compareVersions('1.9.0', '1.9.0')).toBe(0)
    expect(compareVersions('v1.9.0', '1.9.0')).toBe(0)
    expect(compareVersions('1.9.0+abc', '1.9.0+def')).toBe(0)
  })
  it('puts a pre-release before its release and orders pre-releases as semver does', () => {
    expect(compareVersions('1.10.0-beta.1', '1.10.0')).toBe(-1)
    expect(compareVersions('1.10.0', '1.10.0-rc.1')).toBe(1)
    expect(compareVersions('1.10.0-beta.2', '1.10.0-beta.11')).toBe(-1)
    expect(compareVersions('1.10.0-alpha', '1.10.0-beta')).toBe(-1)
    expect(compareVersions('1.10.0-1', '1.10.0-alpha')).toBe(-1)
    expect(compareVersions('1.10.0-alpha', '1.10.0-alpha.1')).toBe(-1)
    expect(compareVersions('1.10.0-beta', '1.9.9')).toBe(1)
  })
  it('is null for anything that is not a version', () => {
    for (const bad of ['', 'latest', '1.9', '1.9.x', '1.9.0.1', '01.9', '1.9.0-', null, undefined, 190, {}]) expect(compareVersions(bad, '1.9.0')).toBeNull()
    expect(compareVersions('1.9.0', 'nope')).toBeNull()
    expect(parseVersion('1.2.3')).toEqual({ core: [1, 2, 3], pre: [] })
  })
})

const json = (body: unknown, init: ResponseInit = {}) => Promise.resolve(new Response(JSON.stringify(body), { status: 200, ...init }))

describe('checking the website for a newer version', () => {
  it('says "latest" when the site has the same version or an older one', async () => {
    expect(await checkForUpdate('https://x.test/version.json', '1.9.0', { fetchFn: () => json({ version: '1.9.0' }) })).toEqual({ kind: 'latest' })
    expect(await checkForUpdate('https://x.test/version.json', '1.10.0', { fetchFn: () => json({ version: '1.9.0' }) })).toEqual({ kind: 'latest' })
  })
  it('says "newer" with the version when the site has a later one', async () => {
    expect(await checkForUpdate('https://x.test/version.json', '1.9.0', { fetchFn: () => json({ version: '1.10.0', released: '2026-12-09' }) })).toEqual({ kind: 'newer', version: '1.10.0' })
    expect(await checkForUpdate('https://x.test/version.json', '1.9.0', { fetchFn: () => json({ version: 'v2.0.0' }) })).toEqual({ kind: 'newer', version: '2.0.0' })
  })
  it('asks for the file and nothing more: no cache, no cookies, no referrer, a deadline', async () => {
    const fetchFn = vi.fn<typeof fetch>(() => json({ version: '1.9.0' }))
    await checkForUpdate('https://x.test/version.json', '1.9.0', { fetchFn })
    const [url, init] = fetchFn.mock.calls[0]
    expect(url).toBe('https://x.test/version.json')
    expect(init).toMatchObject({ cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' })
    expect(init?.signal).toBeInstanceOf(AbortSignal)
    expect(init?.method ?? 'GET').toBe('GET')
    expect(init?.body).toBeUndefined()
    expect(init?.headers).toBeUndefined()
  })
  it('is "failed" for a malformed version, a missing one, a page that is not JSON and an error status', async () => {
    const run = (fetchFn: typeof fetch) => checkForUpdate('https://x.test/v.json', '1.9.0', { fetchFn })
    expect(await run(() => json({ version: 'soon' }))).toEqual({ kind: 'failed' })
    expect(await run(() => json({}))).toEqual({ kind: 'failed' })
    expect(await run(() => json(null))).toEqual({ kind: 'failed' })
    expect(await run(() => Promise.resolve(new Response('<html>', { status: 200 })))).toEqual({ kind: 'failed' })
    expect(await run(() => json({ version: '2.0.0' }, { status: 404 }))).toEqual({ kind: 'failed' })
    expect(await run(() => json({ version: '2.0.0' }, { status: 500 }))).toEqual({ kind: 'failed' })
  })
  it('is "failed" when the connection is refused by the policy or the network, and when it times out', async () => {
    const csp = () => Promise.reject(new TypeError('Failed to fetch'))
    expect(await checkForUpdate('https://x.test/v.json', '1.9.0', { fetchFn: csp })).toEqual({ kind: 'failed' })
    const never = ((_u: unknown, init: RequestInit) => new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(init.signal?.reason)))) as unknown as typeof fetch
    expect(await checkForUpdate('https://x.test/v.json', '1.9.0', { fetchFn: never, timeoutMs: 20 })).toEqual({ kind: 'failed' })
  })
  it('is "offline" when the browser says it has no network, without even asking', async () => {
    const fetchFn = vi.fn()
    expect(await checkForUpdate('https://x.test/v.json', '1.9.0', { fetchFn: fetchFn as unknown as typeof fetch, online: () => false })).toEqual({ kind: 'offline' })
    expect(fetchFn).not.toHaveBeenCalled()
    let calls = 0
    expect(await checkForUpdate('https://x.test/v.json', '1.9.0', { fetchFn: () => Promise.reject(new TypeError('x')), online: () => ++calls < 2 })).toEqual({ kind: 'offline' })
  })
})

describe('where the check goes', () => {
  it('is the project site unless FOLKBRANCH_UPDATE_URL says otherwise; empty means no check; a non-https address is no check', () => {
    expect(updateUrl(undefined)).toBe(DEFAULT_UPDATE_URL)
    expect(updateUrl('')).toBe('')
    expect(updateUrl('   ')).toBe('')
    expect(updateUrl('https://mirror.example/fb/version.json')).toBe('https://mirror.example/fb/version.json')
    expect(updateUrl('http://mirror.example/version.json')).toBe('')
    expect(updateUrl('not a url')).toBe('')
    expect(updateUrl('javascript:alert(1)')).toBe('')
  })
  it('links to the website pages, using the available translations', () => {
    expect(siteLinks('https://folkbranch.com', 'en')).toEqual({ home: 'https://folkbranch.com/', changelog: 'https://folkbranch.com/changelog/', install: 'https://folkbranch.com/install/', privacy: 'https://folkbranch.com/privacy/' })
    expect(siteLinks('https://folkbranch.com/', 'ru').changelog).toBe('https://folkbranch.com/ru/changelog/')
    expect(siteLinks('', 'es')).toEqual({
      home: 'https://folkbranch.com/es/', changelog: 'https://folkbranch.com/es/changelog/',
      install: 'https://folkbranch.com/es/install/', privacy: 'https://folkbranch.com/es/privacy/',
    })
    expect(siteLinks('', 'ca').home).toBe('https://folkbranch.com/ca/')
    expect(siteLinks('', 'ca').install).toBe('https://folkbranch.com/install/')
    expect(siteLinks('https://folkbranch.com/', 'de').privacy).toBe('https://folkbranch.com/privacy/')
    expect(siteLinks('', 'en').home).toBe('https://folkbranch.com/')
  })
})
