// What the assistant changes must show on the chart without a reload: a marker beside a portrait and a relationship line
// between two cards, asked for through the chat (a model that costs nothing, tests/ui/model-stub.mjs) and allowed by a person.
// Then one undo takes it all away. Invented people only.
import { browser, finish, ok, open, O, COOKIE, shot, sleep } from './lib.mjs'

const call = async (path, json, method = 'POST') => {
  const r = await fetch(`${O}/api/v1/${path}`, { method, headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${await r.text()}`)
  return r.json()
}
await call('settings', { assistantEnabled: '1' }, 'PATCH')
const two = async (name) => (await call('persons', { person: { givenName: name, surname: 'Askedtest', sex: 'M', living: false, birthDate: '1900' } })).id
const [a, b] = [await two('Chatter'), await two('Chatted')]
await call('relations', { type: 'spouse', to: a, other: b })
await call(`persons/${b}`, { facts: [{ id: 'kept1', kind: 'Blacksmith', date: '1925', place: '', note: '' }] }, 'PATCH')

const br = await browser()
const { page, ctx, errors } = await open(br, { width: 1440, height: 900 }, { lang: 'en' })
await page.goto(O + '/')
await page.locator('.pcard').first().waitFor({ timeout: 60000 })
ok('the new person has no marker to begin with', (await page.locator(`[data-person="${a}"] .geno-mark`).count()) === 0)

await page.getByRole('button', { name: /^AI/ }).first().click()
const box = page.getByRole('textbox').last()
await box.waitFor({ timeout: 20000 })
await box.fill(`CALL:use_tools:{"groups":["genogram"]};add_marker:{"personId":"${a}","marker":{"kind":"patriarch","from":"1914","to":"1918","note":"Asked in the chat","source":"a letter"}};add_tie:{"aId":"${a}","bId":"${b}","kind":"conflict","direction":"mutual","from":"1950"}`)
await box.press('Enter')
const end = Date.now() + 60000
while (Date.now() < end && !(await page.getByText('Done.').count())) {
  const allow = page.getByRole('button', { name: 'Allow once' })
  if (await allow.count()) await allow.first().click().catch(() => {})
  await sleep(250)
}
ok('the assistant finished, each edit asked first', await page.getByText('Done.').count() > 0)
const graph = await call('graph', null, 'GET')
const mine = graph.persons.find((p) => p.id === a)
const marker = mine.markers?.find((m) => m.kind === 'patriarch')
ok('the marker is on the card with its years, note and source', !!marker && marker.from === '1914' && marker.to === '1918' && marker.note === 'Asked in the chat' && marker.source === 'a letter', JSON.stringify(marker))
const tie = graph.ties.find((t) => (t.aId === a && t.bId === b) || (t.aId === b && t.bId === a))
ok('the line is stored with its kind and its year', tie?.kind === 'conflict' && tie.from === '1950', JSON.stringify(tie))
await sleep(1200)
ok('the marker is drawn beside the portrait without a reload', (await page.locator(`[data-person="${a}"] .geno-mark`).count()) > 0)
ok('the line is drawn between the two cards without a reload', tie ? (await page.locator(`path[data-tie-hit="${tie.id}"]`).count()) > 0 : false)
await shot(page, 'assistant-chart-edits')

const facts = async () => (await call('graph', null, 'GET')).persons.find((p) => p.id === b).facts.length
const wait = async (what) => { const until = Date.now() + 60000; while (Date.now() < until && !(await what())) await sleep(250) }
const more = page.getByRole('button', { name: 'Allow without further asking' }), once = page.getByRole('button', { name: 'Allow once' })
// An edit that would leave a fact out is asked about as a deletion: it names what goes, and offers no "next edits".
await box.fill(`CALL:update_person:{"id":"${b}","patch":{"facts":[]}}`)
await box.press('Enter')
await wait(async () => (await once.count()) > 0 && (await page.getByRole('button', { name: 'Stop' }).count()) === 0)
await sleep(500)
ok('an edit that drops a fact is asked about by itself, and says what goes', (await once.count()) === 1 && (await more.count()) === 0 && (await page.getByText(/Delete: Blacksmith 1925/).count()) === 1)
await shot(page, 'assistant-edit-that-deletes')
await page.getByRole('button', { name: 'Decline' }).click()
await wait(async () => (await page.getByText('Done.').count()) > 1)
ok('declined, the fact stays', (await facts()) === 1)

// One undo for each edit of the answer: both are gone again.
const history = await call('history', null, 'GET')
const mineEntries = history.filter((h) => /Assistant|Ассистент/.test(h.actorName ?? '') && !h.undoneAt)
for (const h of mineEntries.slice(0, 2)) await call(`history/${h.id}/undo`, {})
const after = await call('graph', null, 'GET')
ok('undo takes the marker and the line away', !after.persons.find((p) => p.id === a).markers?.some((m) => m.kind === 'patriarch') && !after.ties.some((t) => t.id === tie?.id), `${mineEntries.length} entries`)
// "Allow without further asking": the one pressed for, three more unasked, and then the assistant asks again.
await box.fill(`CALL:${[1, 2, 3, 4, 5].map((n) => `add_fact:{"personId":"${b}","fact":{"kind":"Counted","note":"${n}"}}`).join(';')}`)
await box.press('Enter')
await wait(() => more.count())
ok('the card says how many edits then go unasked', (await page.getByText('go ahead without asking in this conversation: 3').count()) === 1)
await shot(page, 'assistant-next-edits')
await more.click()
await wait(async () => (await facts()) === 5 && (await once.count()) > 0)
ok('three more go ahead, and the next one is asked about', (await facts()) === 5 && (await once.count()) === 1 && (await more.count()) === 0, `${await facts()} facts`)
await shot(page, 'assistant-asks-again')

ok('no script error', errors.length === 0, errors.join(' | '))
await ctx.close()
await br.close()
finish()
