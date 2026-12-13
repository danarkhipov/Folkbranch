import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { cp, lstat, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { assertOwnedPreviewOutput, collectPreviewFiles } from './landing-preview-output.mjs'

const landingRoot = path.resolve('landing')
const siteSource = path.join(landingRoot, 'site')
const output = path.join(landingRoot, '.generated-browser-preview')
const temporary = await mkdtemp(path.join(landingRoot, '.browser-preview-build-'))
const backup = path.join(landingRoot, `.generated-browser-preview-backup-${process.pid}`)
const markerFile = '.browser-preview-manifest.json'
const markerKind = 'folkbranch-local-browser-preview-v1'

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const run = (script, outdir) => {
  const result = spawnSync(process.execPath, [script, outdir], { stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`${script} failed with status ${result.status}`)
}

async function verifySeed(directory) {
  const manifest = JSON.parse(await readFile(path.join(directory, 'manifest.json'), 'utf8'))
  const database = await readFile(path.join(directory, 'family.sqlite3'))
  const media = await readFile(path.join(directory, 'media.pack'))
  assert.equal(sha256(database), manifest.database, 'seed database hash must match its manifest')
  assert.equal(sha256(media), manifest.media, 'seed media hash must match its manifest')
  return { database: manifest.database, media: manifest.media }
}

try {
  let replace = await assertOwnedPreviewOutput(output, markerFile, markerKind)
  await cp(siteSource, temporary, { recursive: true })
  assert.equal((await lstat(path.join(temporary, 'browser-demo')).catch(() => null)), null, 'tracked landing site must not already contain generated browser demo assets')
  assert.equal((await lstat(path.join(temporary, 'atlas')).catch(() => null)), null, 'tracked landing site must not already contain the atlas copy')

  const browserDemo = path.join(temporary, 'browser-demo')
  run('scripts/browser-demo-assets.mjs', browserDemo)
  run('scripts/browser-demo-seeds.mjs', browserDemo)
  run('scripts/browser-demo-ui.mjs', browserDemo)
  await cp('public/atlas', path.join(temporary, 'atlas'), { recursive: true })

  const english = path.join(temporary, 'index.html')
  const russian = path.join(temporary, 'ru', 'index.html')
  let englishHtml = await readFile(english, 'utf8')
  let russianHtml = await readFile(russian, 'utf8')
  const englishCtas = (englishHtml.match(/href="https:\/\/demo\.folkbranch\.com\/"/g) ?? []).length
  const russianCtas = (russianHtml.match(/href="https:\/\/demo\.folkbranch\.com\/\?lang=ru"/g) ?? []).length
  assert.ok(englishCtas >= 1, 'English landing CTA to the server demo was not found')
  assert.ok(russianCtas >= 1, 'Russian landing CTA to the server demo was not found')
  englishHtml = englishHtml.replaceAll('href="https://demo.folkbranch.com/"', 'href="/browser-demo/?lang=en"')
  russianHtml = russianHtml.replaceAll('href="https://demo.folkbranch.com/?lang=ru"', 'href="/browser-demo/?lang=ru"')
  await writeFile(english, englishHtml)
  await writeFile(russian, russianHtml)

  const seeds = {
    en: await verifySeed(path.join(browserDemo, 'seed', 'en')),
    ru: await verifySeed(path.join(browserDemo, 'seed', 'ru')),
  }
  const files = await collectPreviewFiles(temporary)
  const totalBytes = Object.values(files).reduce((sum, file) => sum + file.bytes, 0)
  await writeFile(path.join(temporary, markerFile), JSON.stringify({ kind: markerKind, seeds, totalBytes, files }, null, 2))

  replace = await assertOwnedPreviewOutput(output, markerFile, markerKind)
  if (replace) {
    try {
      await lstat(backup)
      throw new Error(`Refusing to reuse an existing backup path at ${backup}`)
    } catch (error) { if (error?.code !== 'ENOENT') throw error }
    await rename(output, backup)
  }
  try { await rename(temporary, output) }
  catch (error) {
    if (replace) await rename(backup, output)
    throw error
  }
  if (replace) {
    await assertOwnedPreviewOutput(backup, markerFile, markerKind)
    await rm(backup, { recursive: true })
  }
  console.log(`Prepared ${output} (${(totalBytes / 1024 / 1024).toFixed(1)} MiB; ${Object.keys(files).length} files; hashes verified)`)
} finally {
  await rm(temporary, { recursive: true, force: true })
}
