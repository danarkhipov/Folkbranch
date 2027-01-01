// The table of permissions itself (lib/access/policy.ts): what each risk means at each door, and that nobody decides past it.
// Which viewer gets which answer is checked against the server in access-matrix.test.ts.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { ACCESS_DOC, accessDoc } from '../scripts/gen-access-doc'
import { decide, doorOf, may, POLICY, requireAccess, ruleOf, type Action, type Viewer } from '../lib/access/policy'

const owner: Viewer = { role: 'owner' }, reader: Viewer = { role: 'reader' }, guest: Viewer = { role: 'reader', guest: true }
const token: Viewer = { role: 'editor', tokenId: 't' }, reviewed: Viewer = { ...token, review: true }, trusted: Viewer = { ...token, trustBulk: true }
const helper: Viewer = { role: 'editor', assistant: true }
const actions = Object.keys(POLICY) as Action[]

describe('how a risk is met', () => {
  it.each<[string, Action, string[]]>([
    //                                    owner    reader    guest   token    reviewed  trusted   assistant  allowed edits
    ['an ordinary edit', 'person.edit', ['allow', 'deny', 'deny', 'allow', 'review', 'allow', 'ask', 'allow']],
    ['a deletion', 'person.delete', ['allow', 'deny', 'deny', 'review', 'review', 'allow', 'ask', 'ask']],
    ['a file of people', 'tree.import', ['allow', 'deny', 'deny', 'review', 'review', 'review', 'ask', 'ask']],
    ['taking a change back', 'history.undo', ['allow', 'deny', 'deny', 'allow', 'allow', 'allow', 'ask', 'ask']],
    ['reading', 'tree.read', ['allow', 'allow', 'allow', 'allow', 'allow', 'allow', 'allow', 'allow']],
    ['a story told', 'story.tell', ['allow', 'review', 'deny', 'deny', 'deny', 'deny', 'deny', 'deny']],
    ['the whole tree replaced', 'tree.replace', ['allow', 'deny', 'deny', 'deny', 'deny', 'deny', 'deny', 'deny']],
  ])('%s', (_, action, expected) => {
    expect([owner, reader, guest, token, reviewed, trusted, helper, { ...helper, unasked: true }].map((v) => decide(v, action))).toEqual(expected)
  })

  it('an owner’s assistant is asked about every owner’s matter it may touch, and a token never touches one', () => {
    for (const a of actions.filter((x) => ruleOf(x).risk === 'admin')) {
      expect(['ask', 'deny'], a).toContain(decide({ role: 'owner', assistant: true, unasked: true }, a))
      expect(decide({ role: 'owner', tokenId: 't', trustBulk: true }, a), a).toBe('deny')
    }
  })

  it('a deletion is never an ordinary edit', () => {
    for (const a of actions.filter((x) => /delete|merge|replace|rollback|unask/.test(x))) expect(ruleOf(a).risk, a).toBe('danger')
  })

  it('a draft a person accepted is decided by that person', () => {
    const accepting = { ...owner, tokenId: 't', accepted: true }
    expect([doorOf(accepting), decide(accepting, 'person.delete'), decide(accepting, 'tree.replace')]).toEqual(['session', 'allow', 'allow'])
    expect(may({ ...accepting, role: 'editor' }, 'tree.replace')).toBe(false)
  })

  it('a refusal is a 403', () => {
    expect(() => requireAccess(reader, 'person.edit')).toThrow(expect.objectContaining({ status: 403 }))
    expect(() => requireAccess(reviewed, 'person.edit')).not.toThrow()
  })
})

describe('the table is the only place', () => {
  const root = path.join(__dirname, '..')
  const files = (dir: string): string[] => fs.readdirSync(path.join(root, dir), { recursive: true }).map(String).filter((f) => /\.tsx?$/.test(f)).map((f) => path.join(dir, f))
  const code = (f: string) => fs.readFileSync(path.join(root, f), 'utf8')

  it('each separate handler under app/api enters by it, or is open for a reason said here', () => {
    const open: Record<string, string> = {
      'app/api/v1/[...path]/route.ts': 'the API: admit() asks the table for each route',
      'app/api/mcp/route.ts': 'tokens only; each tool asks the table (toolsFor)',
      'app/api/share/route.ts': 'opens a link for viewing: its secret and password are the way in',
      'app/api/tell/[token]/route.ts': 'the secret of a story link is the way in; submitRecording asks the table',
      'app/api/auth/[...all]/route.ts': 'signing in and out',
      'app/api/health/route.ts': 'says only whether the app is up', 'app/api/version/route.ts': 'says only which build runs',
      'app/api/demo/session/route.ts': 'the demo router’s own secret', 'app/api/demo/usage/route.ts': 'the demo router’s own secret',
    }
    const handlers = files('app/api').filter((f) => f.endsWith('route.ts'))
    expect(handlers.filter((f) => !open[f] && !/await enter\(h, '[\w.]+'\)/.test(code(f)))).toEqual([])
    expect(Object.keys(open).filter((f) => !handlers.includes(f))).toEqual([])
  })

  it('no operation, route, service or screen compares roles or keeps a rule of its own', () => {
    const own = /requireRole|minRole|ownerOnly|\b(a|actor|person|viewer|who|me)\.role [!=]==? '(owner|editor)'|\bme\.role [!=]==|\bhuman: true/
    const found = ['lib/ops', 'lib/api', 'lib/agent', 'lib/ai', 'lib/faces', 'lib/transcribe', 'lib/sync-server', 'app', 'components'].flatMap(files).filter((f) => own.test(code(f)))
    expect(found).toEqual([])
  })

  it('docs/ACCESS.md is made from it: run `pnpm access:doc` after a change', () => {
    expect(fs.readFileSync(ACCESS_DOC, 'utf8')).toBe(accessDoc())
  })

  it('every line of the table is used', () => {
    const all = ['lib', 'app', 'components'].flatMap(files).filter((f) => f !== 'lib/access/policy.ts').map(code).join('\n')
    expect(actions.filter((a) => !all.includes(`'${a}'`))).toEqual([])
  })
})
