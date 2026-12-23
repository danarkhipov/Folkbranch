// Export twenty synthetic charts through the real print dialog, then keep the PNGs and a browsable gallery in the repo.
// Run with Node 24+, FG_CHANNEL=bundled, after pnpm build.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { chromium } from 'playwright-core'
import { startApp } from '../tests/ui/serve.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const out = path.join(root, 'docs/print-gallery-v11')
const images = path.join(out, 'images')
if (process.env.FG_CHANNEL !== 'bundled') throw new Error('Set FG_CHANNEL=bundled to use Playwright Chromium, never system Chrome.')
mkdirSync(images, { recursive: true })
rmSync(images, { recursive: true, force: true })
mkdirSync(images, { recursive: true })

const app = await startApp({ port: 3948, demo: false, people: 300 })
try {
  const { B, cookie } = app
  const auth = cookie.split(/;\s*/).filter((c) => c.includes('=') && !/^(path|domain|samesite|max-age|expires)=/i.test(c)).map((c) => ({ name: c.slice(0, c.indexOf('=')), value: c.slice(c.indexOf('=') + 1), url: B, httpOnly: true }))
  const request = async (route, body, method = 'GET') => {
    const res = await fetch(`${B}/api/v1/${route}`, { method, headers: { cookie, origin: B, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) })
    if (!res.ok) throw new Error(`${route} returned ${res.status}: ${await res.text()}`)
    return res.json()
  }
  const personLines = [], familyLines = []
  let individual = 90000, familyId = 90000
  const fictionalPerson = (name, sex, year = 1850) => {
    const id = individual++
    personLines.push(`0 @I${id}@ INDI\n1 NAME ${name} /Branch/\n1 SEX ${sex}\n1 BIRT\n2 DATE ${year}`)
    return id
  }
  const fictionalFamily = (husband, wife, children) => {
    const id = familyId++
    familyLines.push(`0 @F${id}@ FAM\n1 HUSB @I${husband}@\n1 WIFE @I${wife}@\n${children.map((child) => `1 CHIL @I${child}@`).join('\n')}`)
  }
  // Five ancestor lines with distinct depths, a broad sibling branch, and small family groups.
  let husband = fictionalPerson('TallGen00', 'M', 1690), wife = fictionalPerson('TallMate00', 'F', 1692)
  for (let generation = 1; generation <= 12; generation++) {
    const child = fictionalPerson(`TallGen${String(generation).padStart(2, '0')}`, generation % 2 ? 'F' : 'M', 1690 + generation * 28)
    fictionalFamily(husband, wife, [child])
    if (generation < 12) {
      const spouse = fictionalPerson(`TallMate${String(generation).padStart(2, '0')}`, generation % 2 ? 'M' : 'F', 1692 + generation * 28)
      husband = child; wife = spouse
    }
  }
  husband = fictionalPerson('WideRootM', 'M', 1780); wife = fictionalPerson('WideRootF', 'F', 1782)
  const wideChildren = []
  for (let n = 1; n <= 18; n++) {
    const child = fictionalPerson(`WideChild${String(n).padStart(2, '0')}`, n % 2 ? 'M' : 'F', 1800 + n)
    const spouse = fictionalPerson(`WideMate${String(n).padStart(2, '0')}`, n % 2 ? 'F' : 'M', 1802 + n)
    const grandchild = fictionalPerson(`WideNext${String(n).padStart(2, '0')}`, n % 2 ? 'F' : 'M', 1825 + n)
    fictionalFamily(child, spouse, [grandchild])
    wideChildren.push(child)
  }
  fictionalFamily(husband, wife, wideChildren)
  fictionalPerson('SmallSolo', 'F', 1900)
  const smallPairM = fictionalPerson('SmallPairM', 'M', 1880), smallPairF = fictionalPerson('SmallPairF', 'F', 1882)
  fictionalFamily(smallPairM, smallPairF, [])
  const smallThreeM = fictionalPerson('SmallThreeM', 'M', 1860), smallThreeF = fictionalPerson('SmallThreeF', 'F', 1862), smallThreeChild = fictionalPerson('SmallThreeKid', 'F', 1885)
  fictionalFamily(smallThreeM, smallThreeF, [smallThreeChild])
  const smallFourM = fictionalPerson('SmallFourM', 'M', 1840), smallFourF = fictionalPerson('SmallFourF', 'F', 1842), smallFourA = fictionalPerson('SmallFourA', 'M', 1865), smallFourB = fictionalPerson('SmallFourB', 'F', 1868)
  fictionalFamily(smallFourM, smallFourF, [smallFourA, smallFourB])
  const fictionalGedcom = `0 HEAD\n1 CHAR UTF-8\n${[...personLines, ...familyLines].join('\n')}\n0 TRLR\n`
  const importResponse = await fetch(`${B}/api/v1/gedcom/import`, { method: 'POST', headers: { cookie, origin: B, 'content-type': 'text/plain' }, body: fictionalGedcom })
  if (!importResponse.ok) throw new Error(`Synthetic family import returned ${importResponse.status}: ${await importResponse.text()}`)
  // Give the synthetic archive a representative key without depending on any family data.
  const graph = await request('graph')
  const kinds = ['patriarch', 'matriarch', 'breadwinner', 'family-historian', 'kinkeeper', 'peacemaker', 'caregiver', 'patriarchal-order', 'matriarchal-order', 'early-marriage', 'multiple-marriages', 'divorced', 'many-children']
  const representative = graph.persons.filter((person) => person.givenName?.startsWith('TallGen') || person.givenName?.startsWith('WideRoot') || person.givenName?.startsWith('SmallThree') || person.givenName?.startsWith('SmallFour'))
  for (const [i, person] of [...graph.persons.slice(0, 14), ...representative].entries()) {
    const have = person.markers ?? []
    const add = Array.from({ length: 3 + (i % 3) }, (_, j) => ({ id: `print-gallery-${i}-${j}`, kind: kinds[(i * 3 + j) % kinds.length], from: j % 2 ? '1950' : undefined }))
    await request(`persons/${person.id}`, { markers: [...have, ...add] }, 'PATCH')
  }
  for (let i = 0; i < 6; i++) {
    const a = graph.persons[i], b = graph.persons[(i * 5 + 3) % graph.persons.length]
    if (a && b && a.id !== b.id) await request('ties', { aId: a.id, bId: b.id, kind: i % 2 ? 'close' : 'emotional-support' }, 'POST')
  }

  const profile = mkdtempSync(path.join(tmpdir(), 'folkbranch-print-gallery-'))
  const ctx = await chromium.launchPersistentContext(profile, { headless: true, viewport: { width: 1440, height: 1000 }, locale: 'en-GB', args: ['--use-mock-keychain', '--password-store=basic'] })
  try {
    await ctx.addCookies(auth)
    await ctx.addInitScript(() => { try { localStorage.setItem('folkbranch-tour', '1') } catch {} })
    await ctx.addCookies([{ name: 'folkbranch-lang', value: 'en', url: B }])
    const page = await ctx.newPage()
    await page.goto(B)
    await page.locator('.pcard').first().waitFor({ timeout: 90000 })
    await page.waitForTimeout(1200)
    await page.getByRole('button', { name: 'Print or picture' }).first().click()
    const dialog = page.getByRole('dialog')
    await dialog.waitFor()
    await dialog.getByRole('radio', { name: 'A picture to send' }).check()
    await dialog.getByRole('combobox', { name: 'Resolution', exact: true }).click()
    await page.getByRole('option', { name: '150 dpi', exact: true }).click()
    await dialog.getByRole('combobox', { name: 'Background', exact: true }).click()
    await page.getByRole('option', { name: 'Paper tone', exact: true }).click()

    const choose = async (label, option) => {
      await dialog.getByRole('combobox', { name: label, exact: true }).click()
      await page.getByRole('option', { name: option, exact: true }).click()
      await page.waitForTimeout(250)
    }
    const scenarios = [
      { name: '01-whole-family', label: 'Whole family', part: 'The whole family', root: null },
      ...[0, 5, 12, 20].map((n, i) => ({ name: `wide-${String(i + 2).padStart(2, '0')}`, label: `Wide branch ${i + 1}`, part: "A person's descendants", root: n })),
      { name: 'wide-06', label: 'Wide sibling branch', part: "A person's descendants", rootName: 'WideRootM' },
      ...[3, 5, 7, 9, 11].map((n, i) => ({ name: `tall-${String(i + 7).padStart(2, '0')}`, label: `Tall branch · ${n} generations`, part: "A person's ancestors", rootName: `TallGen${String(n).padStart(2, '0')}` })),
      ...['SmallSolo', 'SmallPairM', 'SmallThreeM', 'SmallFourM', 'SmallFourB'].map((name, i) => ({ name: `small-${String(i + 12).padStart(2, '0')}`, label: `Small family ${i + 1}`, part: "A person's close family", rootName: name })),
      ...[3, 4, 7, 8].map((n, i) => ({ name: `large-${String(i + 17).padStart(2, '0')}`, label: `Large branch ${i + 1}`, part: "A person's descendants", root: n })),
    ]
    const records = []
    for (const scenario of scenarios) {
      await choose('What to include', scenario.part)
      if (scenario.rootName) {
        await dialog.getByRole('combobox', { name: 'Whose branch', exact: true }).click()
        await page.getByRole('option').filter({ hasText: scenario.rootName }).first().click()
        await page.waitForTimeout(300)
      } else if (scenario.root !== null) {
        await dialog.getByRole('combobox', { name: 'Whose branch', exact: true }).click()
        await page.getByRole('option').nth(scenario.root).click()
        await page.waitForTimeout(300)
      }
      const count = await page.locator('svg[data-print=preview] [data-print=chart] rect').count()
      const placement = await page.evaluate(() => {
        const svg = document.querySelector('svg[data-print=preview]')
        const chart = svg?.querySelector('[data-print=chart]')?.getBoundingClientRect()
        const key = svg?.querySelector('[data-print=legend]')?.getBoundingClientRect()
        if (!chart || !key) return 'none'
        if (key.left >= chart.right - 1) return 'right'
        if (key.right <= chart.left + 1) return 'left'
        if (key.top >= chart.bottom - 1) return 'bottom'
        if (key.bottom <= chart.top + 1) return 'top'
        return 'corner'
      })
      const dl = page.waitForEvent('download')
      await dialog.getByRole('button', { name: 'Download the picture' }).click()
      const download = await dl
      const file = path.join(images, `${scenario.name}.png`)
      await download.saveAs(file)
      const meta = await sharp(file).metadata()
      if (meta.format !== 'png' || !meta.width || !meta.height || meta.width < 1 || meta.height < 1) throw new Error(`Invalid PNG: ${file}`)
      const { stat } = await import('node:fs/promises')
      records.push({ ...scenario, count, width: meta.width, height: meta.height, bytes: (await stat(file)).size })
      records.at(-1).placement = placement
      const expectedSide = scenario.name.startsWith('wide-') ? 'bottom' : scenario.name.startsWith('tall-') ? 'right' : null
      if (expectedSide && placement !== 'none' && placement !== expectedSide) throw new Error(`${scenario.name} auto key was ${placement}; expected ${expectedSide}`)
      console.log(`Auto key ${scenario.name}: ${placement}`)
      console.log(`Saved ${scenario.name}: ${meta.width}×${meta.height}, ${count} people`)
    }
    const cards = records.map((r) => `<article><a href="images/${r.name}.png"><img src="images/${r.name}.png" alt="${r.label}, ${r.count} fictional people" loading="lazy"></a><h2>${r.name}: ${r.label}</h2><p>${r.count} people · ${r.width} × ${r.height} px · key ${r.placement} · ${(r.bytes / 1024 / 1024).toFixed(1)} MB</p></article>`).join('\n')
    const tiles = await Promise.all(records.map(async (r, i) => {
      const image = await sharp(path.join(images, `${r.name}.png`)).resize({ width: 450, height: 220, fit: 'contain', background: '#f1ecdf' }).png().toBuffer()
      const label = Buffer.from(`<svg width="450" height="252"><rect width="450" height="252" fill="#fffdf8"/><text x="12" y="239" font-family="sans-serif" font-size="14" fill="#332f27">${String(i + 1).padStart(2, '0')} · ${r.label} · ${r.count} people</text></svg>`)
      return [{ input: label, left: (i % 4) * 470, top: Math.floor(i / 4) * 270 }, { input: image, left: (i % 4) * 470 + 10, top: Math.floor(i / 4) * 270 + 8 }]
    }))
    await sharp({ create: { width: 1880, height: Math.ceil(records.length / 4) * 270, channels: 4, background: '#f5f0e6' } }).composite(tiles.flat()).png().toFile(path.join(out, 'overview.png'))
    writeFileSync(path.join(out, 'index.html'), `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Folkbranch print gallery v11</title><style>body{margin:0;background:#f5f0e6;color:#332f27;font:15px/1.5 system-ui,sans-serif}main{max-width:1440px;margin:auto;padding:32px}h1{font:500 32px/1.2 Georgia,serif}p{color:#756c5f}.overview{width:100%;height:auto;border:1px solid #e4dccd;border-radius:12px;margin:16px 0 24px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px}article{background:#fffdf8;border:1px solid #e4dccd;border-radius:12px;padding:12px;box-shadow:0 2px 8px #342b1a0c}article img{display:block;width:100%;height:230px;object-fit:contain;background:#f1ecdf;border-radius:8px}h2{font:500 17px/1.3 Georgia,serif;margin:12px 0 2px}article p{font-size:13px;margin:0}</style><main><h1>Printing a family tree · release 11</h1><p>20 PNG files exported through the print dialog from a local synthetic archive. Every name and relationship is fictional. The contact sheet compares all charts; open any thumbnail to zoom.</p><img class="overview" src="overview.png" alt="Contact sheet of twenty exported synthetic family charts"><div class="grid">${cards}</div></main></html>`)
    writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(records, null, 2) + '\n')
  } finally {
    await ctx.close()
    rmSync(profile, { recursive: true, force: true })
  }
} finally {
  await app.stop()
}
