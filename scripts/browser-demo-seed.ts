// Build an entirely fictional starting archive using the same loader as the
// installed app. The temporary data directory can never point at a real archive.
import { cp, mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

const lang = process.argv[2]
if (lang !== 'ru' && lang !== 'en') throw new Error('Expected seed language ru or en')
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
  const destination = path.resolve('public/browser-demo/seed', lang)
  await rm(destination, { recursive: true, force: true })
  await mkdir(destination, { recursive: true })
  await getDb().$client.backup(path.join(destination, 'family.sqlite3'))
  await cp(path.join(temporary, 'media'), path.join(destination, 'media'), { recursive: true })
  getDb().$client.close()
} finally {
  await rm(temporary, { recursive: true, force: true })
}
