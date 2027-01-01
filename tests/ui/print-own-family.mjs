// The preview shows the reader's own family, as it is now, and nothing else: every name, the family's name and each
// person's own photo, in every way of saving. An archive of invented people whose names and photos (flat colours no
// chart draws by itself) are found nowhere else. What the drawing is made from is read off the message the window hands
// to its drawing worker; the photos are then looked for in the pixels of the preview.
import sharp from 'sharp'
import { browser, COOKIE, finish, ok, open, O, sleep } from './lib.mjs'
import { dialog, mode, segment } from './print-window.mjs'

const headers = { cookie: COOKIE, origin: O }
async function api(route, method = 'GET', body) {
  const form = body instanceof FormData
  const r = await fetch(`${O}/api/v1/${route}`, { method, headers: { ...headers, ...(body && !form ? { 'content-type': 'application/json' } : {}) }, body: body && (form ? body : JSON.stringify(body)) })
  if (!r.ok) throw new Error(`${method} ${route}: ${r.status} ${await r.text()}`)
  return r.json()
}
/** A flat square of one colour as the person's photo and avatar. */
async function photo(personId, [r, g, b]) {
  const file = await sharp({ create: { width: 200, height: 200, channels: 3, background: { r, g, b } } }).png().toBuffer()
  const form = new FormData()
  form.set('file', new File([file], `${personId}.png`, { type: 'image/png' }))
  form.set('personId', personId)
  const media = await api('media', 'POST', form)
  await api(`persons/${personId}/avatar`, 'PUT', { mediaId: media.id, crop: null })
}
const COLOURS = { magenta: [255, 0, 255], lime: [0, 255, 0], cyan: [0, 255, 255], blue: [0, 0, 255], yellow: [255, 255, 0], orange: [255, 128, 0], red: [255, 0, 0] }

await api('settings', 'PATCH', { familyName: 'Жаворонковы' })
const ids = {}
async function person(key, given, colour, extra, relation) {
  const made = await api('persons', 'POST', { person: { givenName: given, surname: `Жаворонк${extra.sex === 'F' ? 'ова' : 'ов'}`, ...extra }, ...(relation ? { relation } : {}) })
  ids[key] = made.id
  await photo(made.id, COLOURS[colour])
}
await person('prohor', 'Прохор', 'magenta', { sex: 'M', birthDate: '1890', deathDate: '1960', living: false })
await person('agrafena', 'Аграфена', 'lime', { sex: 'F', birthDate: '1892', deathDate: '1970', living: false }, { type: 'spouse', to: ids.prohor })
await person('saveliy', 'Савелий', 'cyan', { sex: 'M', birthDate: '1920', deathDate: '1999', living: false }, { type: 'son', to: ids.prohor, otherParentId: ids.agrafena })
await person('fotinia', 'Фотиния', 'blue', { sex: 'F', birthDate: '1925', deathDate: '1990', living: false }, { type: 'daughter', to: ids.prohor, otherParentId: ids.agrafena })
await person('ulyana', 'Ульяна', 'yellow', { sex: 'F', birthDate: '1922', deathDate: '2005', living: false }, { type: 'spouse', to: ids.saveliy })
await person('dobrynya', 'Добрыня', 'orange', { sex: 'M', birthDate: '1985', living: true }, { type: 'son', to: ids.saveliy, otherParentId: ids.ulyana })

const OWN = {
  prohor: ['Прохор Жаворонков', 'magenta'], agrafena: ['Аграфена Жаворонкова', 'lime'], saveliy: ['Савелий Жаворонков', 'cyan'],
  fotinia: ['Фотиния Жаворонкова', 'blue'], ulyana: ['Ульяна Жаворонкова', 'yellow'], dobrynya: ['Добрыня Жаворонков', 'orange'],
}
const ALL = Object.keys(OWN)
// Words of the invented family the demo and the checks use: none of them may turn up here.
const DEMO = /Соколов|Sokolov|Woods|Whitlock|Белов|Морозов|Келлер|Орлов/

const br = await browser()
const { page, ctx, errors } = await open(br, { width: 1440, height: 900 }, { lang: 'en' })
await ctx.addInitScript(() => {
  // Everything the window sends to be drawn, preview and file alike: the names, the titles and whose portrait is what.
  window.__jobs = []
  const send = Worker.prototype.postMessage
  Worker.prototype.postMessage = function (job, ...rest) {
    if (job && ['sheets', 'picture', 'pdf', 'svg'].includes(job.kind) && job.input?.texts) {
      const { input } = job
      const drawn = input.persons.filter((p) => input.layout.cards.has(p.id))
      const faces = {}
      for (const p of drawn) {
        const source = job.portraits.get(p.id)
        if (!source) continue
        const c = document.createElement('canvas'); c.width = c.height = 1
        const x = c.getContext('2d')
        const take = (image) => { x.drawImage(image, image.width / 2, image.height / 2, 1, 1, 0, 0, 1, 1); faces[input.texts.get(p.id).name] = [...x.getImageData(0, 0, 1, 1).data.slice(0, 3)] }
        if (typeof source === 'string') { const image = new Image(); image.onload = () => take(image); image.src = source }
        else take(source)
      }
      window.__jobs.push({ kind: job.kind, preview: job.kind === 'sheets' || input.scale !== undefined, words: [input.title, input.subtitle, input.block?.name, ...(job.sheetLabels ?? input.sheetLabels ?? [])].filter(Boolean).join(' | '), names: drawn.map((p) => input.texts.get(p.id).name), faces })
    }
    return send.call(this, job, ...rest)
  }
  navigator.canShare = () => true
  navigator.share = async () => {}
})

const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 40)
/** Which of the flat colours are on the preview, by counting their pixels. */
const onPreview = () => page.evaluate(async (colours) => {
  const img = document.querySelector('[data-print=drawing]')
  await img.decode()
  const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight
  const x = c.getContext('2d'); x.drawImage(img, 0, 0)
  const data = x.getImageData(0, 0, c.width, c.height).data
  const count = Object.fromEntries(Object.keys(colours).map((k) => [k, 0]))
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 200) continue
    for (const [name, [r, g, b]] of Object.entries(colours)) if (Math.abs(data[i] - r) < 40 && Math.abs(data[i + 1] - g) < 40 && Math.abs(data[i + 2] - b) < 40) count[name]++
  }
  return Object.keys(count).filter((k) => count[k] >= 12)
}, COLOURS)

const ready = () => page.locator('[data-print=preview][data-preview=ready]').waitFor({ timeout: 60_000 })
const jobs = () => page.evaluate(() => window.__jobs)
/** The last preview drawn for what is on the screen now. */
async function shown() {
  await sleep(350)
  await ready()
  await sleep(100)
  return (await jobs()).filter((j) => j.preview).at(-1)
}
const same = (a, b) => a.length === b.length && [...a].sort().join() === [...b].sort().join()

/** The preview is of exactly these people: their names, their own photos, under this family's name. */
async function own(what, keys, { hidden = [] } = {}) {
  const job = await shown()
  const names = keys.map((k) => (hidden.includes(k) ? 'Living relative' : OWN[k][0]))
  ok(`${what}: the drawing is given these people and no others`, same(job.names, names), job.names.join(', '))
  ok(`${what}: under the family's own name, with no word of another family`, job.words.includes('Жаворонковы') && !DEMO.test(`${job.words} ${job.names.join(' ')}`), job.words.slice(0, 120))
  const wrong = keys.filter((k) => !hidden.includes(k) && !(job.faces[OWN[k][0]] && near(job.faces[OWN[k][0]], COLOURS[OWN[k][1]])))
  ok(`${what}: each face is that person's own photo`, wrong.length === 0, wrong.map((k) => `${OWN[k][0]} ${job.faces[OWN[k][0]]}`).join('; '))
  const expected = keys.filter((k) => !hidden.includes(k)).map((k) => OWN[k][1])
  const seen = await onPreview()
  ok(`${what}: those photos are in the picture's pixels, and nobody else's`, same(seen, expected), `${seen.join(', ')} (expected ${expected.join(', ')})`)
  return job
}
/** The file is made of what the preview showed. */
async function file(what, button, preview) {
  const before = (await jobs()).length
  const download = button.startsWith('Download') ? page.waitForEvent('download', { timeout: 60_000 }) : null
  await dialog(page).getByRole('button', { name: button, exact: true }).click()
  await download
  await page.locator('[data-export=done]').waitFor({ timeout: 60_000 })
  await sleep(200)
  const made = (await jobs()).slice(before).find((j) => !j.preview)
  ok(`${what}: the file is made of the same people and photos as the preview`, !!made && same(made.names, preview.names) && made.names.every((n) => !preview.faces[n] === !made.faces[n] && (!made.faces[n] || near(made.faces[n], preview.faces[n]))), made ? made.names.join(', ') : 'no file job')
}

await page.goto(O); await page.locator('.pcard').first().waitFor({ timeout: 60_000 }); await sleep(1200)
const launch = () => page.getByRole('button', { name: 'Print or picture' }).first()
await launch().click(); await dialog(page).waitFor()

let job = await own('one sheet, PDF', ALL)
await file('one sheet, PDF', 'Download PDF', job)
await segment(page, 'File type', 'SVG')
job = await own('one sheet, SVG', ALL)
await file('one sheet, SVG', 'Download SVG', job)
await segment(page, 'File type', 'PDF')
await mode(page, 'Sheets')
job = await own('taped sheets', ALL)
await file('taped sheets', 'Download PDF', job)
await mode(page, 'Picture')
job = await own('picture', ALL)
ok('picture: it counts the people it holds', job.words.includes('6 people'), job.words)
await file('picture', 'Download the picture', job)
await file('send', 'Send', job)

// Hiding the living, and showing them again: the portrait follows at once.
const hide = dialog(page).getByRole('checkbox', { name: 'Hide living relatives' })
await hide.check()
await own('picture, living hidden', ALL, { hidden: ['dobrynya'] })
await hide.uncheck()
await own('picture, living shown again', ALL)

// One person's branch: up, down, both, and another person. A drawing of the former choice never stands for the new one.
await segment(page, 'What to include', "A person's branch")
// A family this small has no search box in the list (eight people or fewer): the name is pressed.
async function pick(who) {
  await dialog(page).getByRole('combobox', { name: 'Whose branch', exact: true }).click()
  await page.getByRole('listbox').getByRole('option').filter({ hasText: who }).first().click()
  await sleep(150)
}
const stale = () => page.evaluate(() => document.querySelector('[data-print=preview]').dataset.preview !== 'ready' && !!document.querySelector('[data-print=drawing]'))
await pick('Савелий')
await own('branch of Савелий, both', ['prohor', 'agrafena', 'saveliy', 'ulyana', 'dobrynya'])
await dialog(page).getByRole('radiogroup', { name: 'Which way' }).getByRole('radio', { name: 'Ancestors' }).click()
ok('a changed branch: the drawing of the former one is taken away at once', !(await stale()))
await own('branch of Савелий, ancestors', ['prohor', 'agrafena', 'saveliy'])
await segment(page, 'Which way', 'Descendants')
await own('branch of Савелий, descendants', ['saveliy', 'ulyana', 'dobrynya'])
await pick('Фотиния')
ok('another person: the drawing of the former one is taken away at once', !(await stale()))
await segment(page, 'Which way', 'Ancestors')
await own('branch of Фотиния, ancestors', ['prohor', 'agrafena', 'fotinia'])
await mode(page, 'One sheet')
await own('branch of Фотиния on one sheet', ['prohor', 'agrafena', 'fotinia'])

// The archive changes while the window is open: a new name and a new photo are on the preview without reopening.
await mode(page, 'Picture')
await api(`persons/${ids.fotinia}`, 'PATCH', { givenName: 'Пелагея' })
await photo(ids.fotinia, COLOURS.red)
OWN.fotinia = ['Пелагея Жаворонкова', 'red']
await page.waitForFunction(() => { const j = window.__jobs.filter((x) => x.preview).at(-1); const face = j?.faces['Пелагея Жаворонкова']; return face && face[0] > 200 && face[2] < 80 }, null, { timeout: 30_000 }).catch(() => {})
await own('after an edit, window open', ['prohor', 'agrafena', 'fotinia'])

// Closed and opened again after another change: nothing is left over from the last time.
await dialog(page).getByRole('button', { name: 'Close' }).click(); await sleep(400)
await photo(ids.prohor, COLOURS.blue)
OWN.prohor = [OWN.prohor[0], 'blue']
await sleep(1500)
await launch().click(); await dialog(page).waitFor()
// Hidden before anything was drawn, then shown: the real photo comes, not the stand-in drawn a moment ago.
await dialog(page).getByRole('checkbox', { name: 'Hide living relatives' }).check()
await own('opened again, living hidden', ALL, { hidden: ['dobrynya'] })
await dialog(page).getByRole('checkbox', { name: 'Hide living relatives' }).uncheck()
await own('opened again, everyone shown', ALL)

// The chart's layers and the language are followed: photos switched off are not in the drawing, Russian words are Russian.
const names = ALL.map((k) => OWN[k][0])
async function reopen(button) {
  await page.reload(); await page.locator('.pcard').first().waitFor({ timeout: 60_000 }); await sleep(1200)
  await page.getByRole('button', { name: button }).first().click(); await dialog(page).waitFor()
}
await page.evaluate(() => localStorage.setItem('folkbranch.chart.layers', JSON.stringify({ photos: false })))
await reopen('Print or picture')
let drawn = await shown()
const colours = await onPreview()
ok('photos switched off on the chart: the same people, and no photo of theirs', same(drawn.names, names) && colours.length === 0, colours.join(', '))
await page.evaluate(() => localStorage.removeItem('folkbranch.chart.layers'))
await ctx.addCookies([{ name: 'folkbranch-lang', value: 'ru', url: O }])
await reopen('Печать и картинка')
await dialog(page).getByRole('radiogroup', { name: 'Как сохранить' }).getByRole('radio', { name: 'Картинка', exact: true }).click()
drawn = await shown()
ok('in Russian the same family is drawn with Russian words', drawn.kind === 'picture' && same(drawn.names, names) && drawn.words.includes('Жаворонковы') && drawn.words.includes('6 человек'), drawn.words)

ok('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '))
await ctx.close()
await br.close()
finish()
