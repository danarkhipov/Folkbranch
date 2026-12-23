// Every word that goes into a printed or exported chart is in the language the page is read in: the title and key, the
// signature over the family's name, the sheets' labels, the people's life ranges (the word for "still alive" too), the
// count of people and the date, in every language and every way of saving (picture, sheets, PDF). What the window hands to its
// drawing worker is read off the message, so it is the very text the file carries. The archive's own language is Russian
// here, so a Russian word turning up in another language's file is the failure this looks for.
import { readFileSync } from 'node:fs'
import { browser, finish, ok, open, O, sleep } from './lib.mjs'

const registry = readFileSync(new URL('../../lib/languages.ts', import.meta.url), 'utf8')
const LANGS = [...registry.matchAll(/^ {2}'?([A-Za-z-]+)'?: \{(.*)\},?$/gm)].filter((m) => !/hidden: true/.test(m[2]) && m[1] !== 'xx').map((m) => ({ code: m[1], open: /openEnd: '([^']+)'/.exec(m[2])?.[1] }))
const only = process.env.LANGS?.split(',')
const words = (lang) => JSON.parse(readFileSync(new URL(`../../locales/${lang}.json`, import.meta.url), 'utf8'))
// Words of the service text that are English and nothing else; a word two languages share is not listed.
const ENGLISH = /\b(branch|ancestors|descendants|generation|legend|printed|born|died|living relative|family tree|made with|lines & symbols|relationships|marriage|woman)\b/i
const SHARES = { fr: /descendants|legend/i, ca: /legend/i, es: /legend|marriage/i, it: /legend/i, pt: /legend/i, pl: /legend/i, en: /./ }

const br = await browser()
for (const l of LANGS.filter((x) => !only || only.includes(x.code))) {
  const { page, ctx, errors } = await open(br, { width: 1180, height: 820 }, { lang: l.code })
  await ctx.addInitScript(() => {
    window.__jobs = []
    const post = Worker.prototype.postMessage
    const data = (v) => /^[MmLlCcHhVvZzAaSsQqTt0-9 .,eE+\-]+$/.test(v) || /^(#|data:|blob:|https?:|\/)/.test(v) || v.length > 400
    const walk = (v, out, depth = 0) => {
      if (depth > 8 || v == null) return
      if (typeof v === 'string') { if (!data(v) && /\p{L}/u.test(v)) out.add(v); return }
      if (typeof v !== 'object' || (typeof ImageBitmap !== 'undefined' && v instanceof ImageBitmap)) return
      if (v instanceof Map) { for (const x of v.values()) walk(x, out, depth + 1); return }
      if (Array.isArray(v)) { for (const x of v) walk(x, out, depth + 1); return }
      for (const [k, x] of Object.entries(v)) if (!['layout', 'portraits', 'persons', 'edges', 'unions', 'cards', 'strokes', 'fills', 'paths', 'shapes', 'box', 'picture', 'image', 'icon'].includes(k)) walk(x, out, depth + 1)
    }
    Worker.prototype.postMessage = function (job, ...rest) {
      try {
        if (job && job.kind) {
          const out = new Set()
          walk({ input: job.input, sheetLabels: job.sheetLabels }, out)
          for (const o of job.input.legend?.ops ?? job.input.plan?.legend?.ops ?? []) if (o.k === 'text') out.add(o.text)
          window.__jobs.push({ kind: job.kind, strings: [...out] })
        }
      } catch {}
      return post.call(this, job, ...rest)
    }
  })
  await page.goto(O + '/')
  await page.locator('.pcard').first().waitFor({ timeout: 60000 })
  await sleep(800)
  await page.locator('[data-warm=print]').first().click()
  await page.getByRole('dialog').first().waitFor()
  const seen = { picture: new Set(), sheets: new Set(), pdf: new Set() }
  // The drawing is asked for a little after the press, later on a busy machine: waited for, not guessed.
  const take = async (into, kinds) => { await sleep(1800); await page.waitForFunction((kinds) => window.__jobs.some((j) => kinds.includes(j.kind)), kinds, { timeout: 20_000 }).catch(() => {}); const jobs = await page.evaluate(() => { const j = window.__jobs; window.__jobs = []; return j }); for (const j of jobs) if (kinds.includes(j.kind)) j.strings.forEach((s) => into.add(s)) }
  const groups = page.locator('[role=dialog] [role=radiogroup]')
  await groups.nth(1).locator('[role=radio]').nth(2).click(); await take(seen.picture, ['picture'])
  await groups.nth(1).locator('[role=radio]').nth(1).click(); await take(seen.sheets, ['sheets'])
  await groups.nth(1).locator('[role=radio]').nth(0).click(); await take(seen.sheets, ['sheets'])
  const download = page.waitForEvent('download', { timeout: 120000 })
  await page.locator('[data-print=actions] button').first().click()
  await download
  await take(seen.pdf, ['pdf'])

  const at = l.code
  const text = (set) => [...set]
  const made = words(l.code)['Made with Folkbranch']
  if (l.code !== 'en') ok(`${at}: the picture is signed with the translated line`, seen.picture.has(made), `${made}`)
  ok(`${at}: the picture's caption counts the people in this language`, text(seen.picture).some((s) => / · \d+ /.test(s) && s.includes(' · ') && !ENGLISH.test(s) || l.code === 'en'), text(seen.picture).find((s) => / · \d+ /.test(s)) ?? 'no caption')
  for (const [name, set] of Object.entries(seen)) {
    ok(`${at}: ${name}: something was drawn`, set.size > 20, String(set.size))
    const living = text(set).filter((s) => /\d{4}\s*[–-]\s*\D+$/.test(s))
    ok(`${at}: ${name}: a living person's range ends in "${l.open}"`, living.length > 0 && living.every((s) => s.endsWith(l.open)), living.slice(0, 2).join(' | '))
    const others = LANGS.filter((o) => o.code !== l.code && o.open !== l.open).map((o) => o.open)
    ok(`${at}: ${name}: no other language's word for "now"`, !text(set).some((s) => others.some((w) => s.endsWith(` ${w}`))), text(set).filter((s) => others.some((w) => s.endsWith(` ${w}`))).slice(0, 2).join(' | '))
    if (l.code !== 'en') {
      const left = text(set).filter((s) => ENGLISH.test(s) && !(SHARES[l.code.split('-')[0]]?.test(s)))
      ok(`${at}: ${name}: no English service words left`, left.length === 0, left.slice(0, 3).join(' | '))
    }
  }
  if (l.code !== 'en') ok(`${at}: the sheets are labelled in this language`, text(seen.sheets).some((s) => s.includes(words(l.code).Page_sheet) || s.includes(words(l.code).row)), words(l.code).Page_sheet)
  ok(`${at}: no page error`, errors.length === 0, errors.join('; '))
  await ctx.close()
}
await br.close()
finish()
