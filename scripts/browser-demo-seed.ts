// Build an entirely fictional starting archive using the same loader as the
// installed app. The temporary data directory can never point at a real archive.
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { createHash } from 'node:crypto'

const lang = process.argv[2]
if (lang !== 'ru' && lang !== 'en' && lang !== 'ca' && lang !== 'es') throw new Error('Expected seed language ru or en')
const outputRoot = path.resolve(process.argv[3] ?? 'public/browser-demo')
const temporary = await mkdtemp(path.join(path.resolve('node_modules/.cache'), 'folkbranch-browser-seed-'))
process.env.DATA_DIR = temporary
delete process.env.RAILWAY_VOLUME_MOUNT_PATH
delete process.env.RAILWAY_PROJECT_ID
delete process.env.FOLKBRANCH_DEMO
try {
  const { loadDemo } = await import('../lib/demo')
  const { getDb } = await import('../lib/db')
  const { setSetting } = await import('../lib/ops/app-config')
  setSetting('language', lang)
  const { addTie } = await import('../lib/ops/ties')
  const { DEMO_NAMES } = await import('../lib/demo-names')
  setSetting('familyName', DEMO_NAMES[lang === 'ru' ? 'ru' : 'en'].family)
  const { people } = await loadDemo('demo', 'Demo', lang)
  const actor = { userId: 'demo', name: 'Demo', role: 'owner' as const, personId: null }
  for (const [kind, a, b] of [
    ['close','iva','ann'], ['care','nik','var'], ['conflict','fed','olg'], ['close','bas','ana'],
    ['friendship','ann','olg'], ['distant','iva','fed'], ['partnership','nik','iva'], ['fused','ele','ann'],
  ]) addTie(actor, { kind, aId: people.get(a), bId: people.get(b), direction: kind === 'care' ? 'forward' : 'mutual' })
  const destination = path.join(outputRoot, 'seed', lang)
  await rm(destination, { recursive: true, force: true })
  await mkdir(destination, { recursive: true })
  await getDb().$client.backup(path.join(destination, 'family.sqlite3'))
  const source = path.join(temporary, 'media')
  const all = (await readdir(source)).sort()
  const names = process.env.PUBLIC_DEMO ? all.filter(name => name.endsWith('.thumb.webp')) : all
  if (process.env.PUBLIC_DEMO) {
    await mkdir(path.join(destination, 'photos'), { recursive: true })
    for (const name of all) if (!names.includes(name))
      await writeFile(path.join(destination, 'photos', name), await readFile(path.join(source, name)))
  }
  const files = await Promise.all(names.map((name) => readFile(path.join(source, name))))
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
