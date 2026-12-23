// Run after run.mjs --keep-work, with the candidate built. Only synthetic snapshots.
import fs from 'node:fs'
import path from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { randomBytes, createHmac } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { chromium } from 'playwright-core'
import sharp from 'sharp'
import Database from 'better-sqlite3'
import { repo, runIn } from './lib.mjs'

const [root, port, ...tags] = process.argv.slice(2)
if (!/^\d{4}$/.test(port) || !tags.length) throw Error('Usage: editor.mjs OUT PORT TAG...')
const app = process.env.UPGRADE_APP ? path.resolve(process.env.UPGRADE_APP) : repo
const url = 'http://127.0.0.1:' + port
const browser = await chromium.launch({ headless: true, args: ['--use-mock-keychain', '--password-store=basic'] })
try {
  for (const tag of tags) await test(tag)
} finally { await browser.close() }

async function test(tag) {
  if (!/^v\d+\.\d+\.\d+$/.test(tag)) throw Error(tag)
  const dir = path.resolve(root, tag)
  const data = path.join(dir, 'editor-' + port)
  const snap = path.join(dir, 'snapshot')
  if (JSON.parse(fs.readFileSync(path.join(snap, 'seed-log.json'))).tag !== tag) throw Error(tag)
  fs.rmSync(data, { recursive: true, force: true })
  fs.cpSync(snap, data, { recursive: true })
  // Old releases created both WebP sizes at upload. Raw SQL media fixtures have only originals.
  for (const file of fs.readdirSync(path.join(data, 'media')).filter(f => f.endsWith('.png'))) {
    for (const size of ['medium', 'thumb']) await sharp(path.join(data, 'media', file)).webp().toFile(path.join(data, 'media', file.replace('.png', '.' + size + '.webp')))
  }
  const secret = randomBytes(32).toString('hex')
  const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', port], {
    cwd: app, env: { ...process.env, DATA_DIR: data, BETTER_AUTH_URL: url, BETTER_AUTH_SECRET: secret, NODE_ENV: 'production', FOLKBRANCH_TELEMETRY: 'off', FOLKBRANCH_AUTO_BACKUP: '0', NEXT_TELEMETRY_DISABLED: '1' },
    stdio: ['ignore', 'pipe', fs.openSync(data + '.log', 'w')]
  })
  const db = new Database(path.join(data, 'family.db'))
  const read = table => db.prepare('select * from ' + table + ' order by rowid').all()
  const context = await browser.newContext({ locale: 'ru-RU', serviceWorkers: 'block' })
  const results = []
  try {
    await new Promise((resolve, reject) => {
      server.once('exit', () => reject(Error('start failed')))
      server.stdout.on('data', b => { if (b.toString().includes('Ready')) resolve() })
    })
    for (let i = 0; i < 100; i++) {
      if (server.exitCode !== null) throw Error('start failed')
      if (await fetch(url + '/api/health').catch(() => null)) break
      await sleep(150)
    }
    const sig = createHmac('sha256', secret).update('tok-u-owner').digest('base64')
    await context.addCookies([{ url, name: 'better-auth.session_token', value: encodeURIComponent('tok-u-owner.' + sig) }])
    const people = read('persons'), pages = read('pages'), ties = read('ties')
    const tasks = people.flatMap(person => {
      const list = pages.filter(p => p.person_id === person.id)
      return (list.length ? list : [null]).map((pg, i) => ({ person, pg, card: !i }))
    })
    fs.writeFileSync(data + '-before.json', JSON.stringify({ people, pages, ties }))
    const ids = process.env.PAGE_IDS?.split(',')
    const queue = ids ? tasks.filter(t => ids.includes(t.pg?.id))
      : process.env.CARDS ? tasks.filter(t => t.card)
      : process.env.SMOKE ? tasks.slice(0, Number(process.env.SMOKE)) : tasks
    if (ids && ids.length !== queue.length) throw Error('Missing page')
    if (!queue.length) throw Error('No test cases')
    const expected = queue.length
    async function worker() {
      const ctx = await browser.newContext({ locale: 'ru-RU', serviceWorkers: 'block', storageState: await context.storageState() })
      const p = await ctx.newPage()
      p.on('response', res => { if (res.status() >= 400) console.log(res.status(), new URL(res.url()).pathname) })
      p.setDefaultTimeout(25000)
      p.on('pageerror', e => console.error(tag, e.message.slice(0, 180)))
      while (queue.length) {
        const { person, pg, card } = queue.shift()
        const r = { id: pg?.id, person: person.id, card }
        results.push(r)
        try {
          if (card || p.url() === 'about:blank') await p.goto(url + '/?p=' + person.id, { waitUntil: 'domcontentloaded' })
          const panel = p.locator('aside.panel')
          await panel.waitFor()
          if (card) {
            const field = panel.locator('.pch-name-text input, .pch-name-text textarea').first()
            r.name = await field.inputValue()
            await field.fill(person.given_name + 'X')
            await field.blur()
            for (const tab of [/Сведения|Details/, /Генограмма|Genogram/, /Фото|Photos/, /Рассказы|Stories/]) {
              const button = panel.getByRole('tab', { name: tab })
              if (!await button.count()) continue
              await button.click()
              if (tab.test('Генограмма')) await panel.getByText(/^(Отношения|Relationships)$/).first().waitFor()
              else await sleep(350)
              r.tabs ??= []
              r.tabs.push(await panel.innerText())
              if (['Николай', 'Анна', 'Сергей'].includes(r.name)) {
                await p.screenshot({ path: data + '-' + person.id + '-' + r.tabs.length + '.png' })
              }
            }
          }
          if (pg) {
            await p.evaluate(pg => localStorage.setItem('pages-last:' + pg.person_id, JSON.stringify({ id: pg.id, view: 'page' })), pg)
            await p.goto(url + '/?p=' + person.id, { waitUntil: 'domcontentloaded' })
            await panel.getByRole('tab', { name: /Биография|Biography/ }).click()
            const title = panel.locator('[data-page-title]')
            const editor = panel.locator('.bn-editor').first()
            await editor.waitFor()
            if (pg.content !== '[]') {
              await editor.locator('[data-content-type=image]').first().scrollIntoViewIfNeeded()
              r.images = await editor.locator('[data-content-type=image]').first().evaluate(e => e.outerHTML)
              r.loaded = await p.waitForFunction(() => !!document.querySelector('.bn-editor [data-content-type=image] img')?.naturalWidth, null, { timeout: 15000 }).then(() => true, () => false)
            }
            r.text = await editor.innerText()
            r.html = await editor.innerHTML()
            r.title = await title.inputValue()
            if (r.title !== pg.title) throw Error('wrong page ' + r.title)
            if (results.length <= 5) {
              await sleep(1200)
              await p.screenshot({ path: data + '-' + pg.id + '.png' })
            }
            const ack = p.waitForResponse(res => {
              const req = res.request()
              return res.ok() && ((res.url().endsWith('/sync/doc/' + pg.id) && req.postData()?.includes('"update"')) ||
                (res.url().endsWith('/pages/' + pg.id) && req.method() === 'PATCH'))
            })
            await title.fill(pg.title + 'X')
            await title.blur()
            await ack
            if (process.env.REOPEN) {
              await p.reload({ waitUntil: 'domcontentloaded' })
              await panel.getByRole('tab', { name: /Биография|Biography/ }).click()
              await editor.waitFor()
              if (pg.content !== '[]') await editor.locator('[data-content-type=image]').first().waitFor()
              r.reopened = (await title.inputValue()) === pg.title + 'X' && (await editor.innerText()) === r.text
            }
          }
        } catch (e) {
          r.error = e.message.slice(0, 240)
          console.error(tag, r.error, (await p.locator('body').innerText().catch(() => '')).slice(-240))
          if (results.filter(a => a.error).length >= 4) queue.length = 0
        }
      }
      await ctx.close()
    }
    await Promise.all(Array.from({ length: 4 }, worker))
    await sleep(3500)
    const after = { expected, ties: read('ties'), people: read('persons'), pages: read('pages'), results }
    for (const r of results) if (r.id) r.saved = after.pages.find(p => p.id === r.id)?.title === r.title + 'X'
    fs.writeFileSync(data + '-after.json', JSON.stringify(after))
    console.log(tag, results.length, 'saved', results.filter(x => x.saved).length, 'cards', after.people.filter(x => x.given_name.endsWith('X')).length, 'errors', results.filter(x => x.error).length)
    for (const [route, ext] of [['/api/archive', 'zip'], ['/api/v1/gedcom/export', 'ged']]) {
      const response = await context.request.get(url + route)
      if (!response.ok()) throw Error(route + response.status())
      fs.writeFileSync(data + '.' + ext, await response.body())
    }
    execFileSync('unzip', ['-tq', data + '.zip'])
  } finally {
    await context.close()
    db.close()
    server.kill()
    if (server.exitCode === null) await new Promise(resolve => server.once('exit', resolve))
  }
  const back = runIn(path.resolve(root, '_work/trees', tag), 'check.mjs', { DATA_DIR: data }, ['--write'])
  fs.writeFileSync(data + '-back.log', back.stdout + back.stderr)
  if (back.status) throw Error('rollback')
}
