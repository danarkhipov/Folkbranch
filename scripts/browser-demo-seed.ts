// Build an entirely fictional starting archive using the same loader as the
// installed app. The temporary data directory can never point at a real archive.
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'

const lang = process.argv[2]
if (lang !== 'ru' && lang !== 'en') throw new Error('Expected seed language ru or en')
const outputRoot = path.resolve(process.argv[3] ?? 'public/browser-demo')
const temporary = await mkdtemp(path.join(tmpdir(), 'folkbranch-browser-seed-'))
process.env.DATA_DIR = temporary
delete process.env.RAILWAY_VOLUME_MOUNT_PATH
delete process.env.RAILWAY_PROJECT_ID
delete process.env.FOLKBRANCH_DEMO
try {
  const { loadDemo } = await import('../lib/demo')
  const { getDb } = await import('../lib/db')
  const { setSetting } = await import('../lib/ops/app-config')
  setSetting('language', lang)
  await loadDemo('demo', 'Demo', lang)
  const destination = path.join(outputRoot, 'seed', lang)
  await rm(destination, { recursive: true, force: true })
  await mkdir(destination, { recursive: true })
  await getDb().$client.backup(path.join(destination, 'family.sqlite3'))
  const source = path.join(temporary, 'media')
  const names = (await readdir(source)).sort()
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
