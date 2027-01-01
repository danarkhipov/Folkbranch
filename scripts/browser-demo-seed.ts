// Build an entirely fictional starting archive using the same loader as the
// installed app. The temporary data directory can never point at a real archive.
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import { createHash } from 'node:crypto'
import { DEMO_LANGS, type DemoLang } from '../lib/browser-demo/words'

const lang = process.argv[2] as DemoLang
if (!(DEMO_LANGS as readonly string[]).includes(lang)) throw new Error(`Expected a seed language: ${DEMO_LANGS.join(', ')}`)
const outputRoot = path.resolve(process.argv[3] ?? 'public/browser-demo')
const temporary = await mkdtemp(path.join(path.resolve('node_modules/.cache'), 'folkbranch-browser-seed-'))
process.env.DATA_DIR = temporary
delete process.env.RAILWAY_VOLUME_MOUNT_PATH
delete process.env.RAILWAY_PROJECT_ID
delete process.env.FOLKBRANCH_DEMO
try {
  const { loadDemo } = await import('../lib/demo')
  const { demoNames } = await import('../lib/demo-data/names-of')
  const { getDb } = await import('../lib/db')
  const { setSetting } = await import('../lib/ops/app-config')
  setSetting('language', lang)
  const { addTie } = await import('../lib/ops/ties')
  setSetting('familyName', demoNames(lang).family)
  const { people } = await loadDemo('demo', 'Demo', lang)
  const actor = { userId: 'demo', name: 'Demo', role: 'owner' as const, personId: null }
  for (const [kind, a, b] of [
    ['close','iva','ann'], ['care','nik','var'], ['conflict','fed','olg'], ['close','bas','ana'], ['close','gav','xen'],
    ['friendship','ann','olg'], ['distant','iva','fed'], ['partnership','nik','iva'], ['fused','ele','ann'],
  ]) addTie(actor, { kind, aId: people.get(a), bId: people.get(b), direction: kind === 'care' ? 'forward' : 'mutual' })
  const destination = path.join(outputRoot, 'seed', lang)
  await rm(destination, { recursive: true, force: true })
  await mkdir(destination, { recursive: true })
  await getDb().$client.backup(path.join(destination, 'family.sqlite3'))
  const source = path.join(temporary, 'media')
  const all = (await readdir(source)).sort()
  // Only the public, temporary demo has an origin for gallery files. Offline archives keep every original.
  let names = all
  if (process.env.PUBLIC_DEMO) {
    const avatars = getDb().$client.prepare('SELECT DISTINCT avatar_media_id FROM persons WHERE avatar_media_id IS NOT NULL').pluck().all()
    names = avatars.map(id => `${id}.avatar.webp`).sort()
    await mkdir(path.join(destination, 'photos'), { recursive: true })
    for (const name of all) await writeFile(path.join(destination, 'photos', name), await readFile(path.join(source, name)))
  }
  const files = await Promise.all(names.map(async name => {
    if (!process.env.PUBLIC_DEMO) return readFile(path.join(source, name))
    // Preserve the aspect ratio and the stored face crop. The gallery still gets its full-size thumbnail.
    const thumb = path.join(source, name.replace('.avatar.webp', '.thumb.webp'))
    const image = sharp(thumb)
    if ((await image.metadata()).width <= 144) return readFile(thumb)
    return image.resize({ width: 144 }).webp({ quality: 80 }).toBuffer()
  }))
  let offset = 0
  const index = Object.fromEntries(names.map((name, index) => {
    const entry = { offset, size: files[index].length }
    offset += entry.size
    return [name, entry]
  }))
  const header = Buffer.from(JSON.stringify(index))
  const length = Buffer.alloc(4)
  length.writeUInt32BE(header.length)
  const media = Buffer.concat([length, header, ...files])
  await writeFile(path.join(destination, 'media.pack'), media)
  const database = await readFile(path.join(destination, 'family.sqlite3'))
  const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
  await writeFile(path.join(destination, 'manifest.json'), JSON.stringify({ version: 1, database: sha256(database), media: sha256(media) }))
  getDb().$client.close()
} finally {
  await rm(temporary, { recursive: true, force: true })
}
