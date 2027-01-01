// Writes docs/ACCESS.md from the table of permissions (lib/access/policy.ts): `pnpm access:doc`.
// tests/access-policy.test.ts fails when the page and the table differ.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { decide, FOR_AGENTS, POLICY, ruleOf, type Action, type Decision, type Risk, type Viewer } from '../lib/access/policy'

export const ACCESS_DOC = path.join(path.dirname(fileURLToPath(import.meta.url)), '../docs/ACCESS.md')

const ROLE = { reader: 'everyone with an account', editor: 'editors, the owner', owner: 'the owner' }
const WORD: Record<Decision, string> = { allow: 'yes', review: 'waits for review', ask: 'asks first', deny: '–' }
/** The role is the lowest that may: a row says what a door adds to it or takes away. */
const cell = (action: Action, door: Omit<Viewer, 'role'>) => WORD[decide({ role: ruleOf(action).min, ...door }, action)]
const row = (cells: string[]) => `| ${cells.join(' | ')} |`

const RISKS: Record<Risk, string> = {
  read: 'changes nothing in the archive', send: 'changes nothing, but hands something to a service outside', write: 'an ordinary edit', undo: 'takes changes back',
  danger: 'deletes, or changes many at once', import: 'brings in a whole file', admin: 'the owner’s own matters',
}

export function accessDoc() {
  const token = { tokenId: 't' }
  const risks = (Object.keys(RISKS) as Risk[]).map((r) => row([`\`${r}\``, RISKS[r],
    `${WORD[FOR_AGENTS[r].assistant({ role: 'owner' })]}${r === 'write' ? '; or lets three in a conversation through, if the person said so' : ''}`,
    ...[{ ...token, review: true }, token, { ...token, trustBulk: true }].map((v) => WORD[FOR_AGENTS[r].token({ role: 'editor', ...v })])]))
  const actions = (Object.keys(POLICY) as Action[]).map((a) => {
    const { min, doors, risk, what } = ruleOf(a)
    const people = !doors.includes('session') ? '–' : min === 'reader' && risk === 'write' ? 'everyone with an account; a reader’s waits for review' : ROLE[min]
    return row([what, people, doors.includes('link') ? 'by a story link; waits for review' : cell(a, { guest: true }) === 'yes' ? 'yes' : '–', cell(a, { assistant: true }), cell(a, { ...token, review: true }), cell(a, token), cell(a, { ...token, trustBulk: true }), `\`${a}\``])
  })
  return `# Who may do what

This page is made from the table in [lib/access/policy.ts](../lib/access/policy.ts) by \`pnpm access:doc\`: change the table, not this page. The server, the assistant, the review queue and the buttons on the screens read the same table.

There are three roles. A **reader** sees the family without its living members and without what is kept private, and may suggest corrections. An **editor** sees everyone, changes the archive, and accepts or rejects what others suggest. The **owner** also decides who has access and runs the server. Nobody can give one editor other rights than another.

Someone may come in by another door, which never gives more than the role:

- a **link for viewing** shows what a reader sees, or one branch of it, and changes nothing;
- the **assistant** in the app has the role of the person talking to it, and asks before it changes anything, except for a few ordinary edits that person lets through (see the table);
- a **token** for a program is a reader or an editor, never the owner. The owner chooses whether its edits wait for review, apply at once, or apply at once together with deleting and changing many at once (**trusted**);
- a **story link** takes a recording, and nothing else.

What this page does not say: which people and details are left out of an answer. That is the same for everyone who sees as a reader, and what a model is given is narrower still ([PRIVACY.md](PRIVACY.md), [AGENT_GUIDE.md](AGENT_GUIDE.md#privacy)). A few refusals depend on what is in the archive: the last owner stays an owner, a token undoes only its own changes, and a saved view behind a working link is widened by the owner alone.

## What each kind of action means for a program

| Kind | What it is | The assistant | Token, edits reviewed | Token, edits at once | Token, trusted |
|---|---|---|---|---|---|
${risks.join('\n')}

## Every action

“Yes” for a program means: when its role is one of those under **People**.

| Action | People | By a link | The assistant | Token, edits reviewed | Token, edits at once | Token, trusted | In the code |
|---|---|---|---|---|---|---|---|
${actions.join('\n')}
`
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) fs.writeFileSync(ACCESS_DOC, accessDoc())
