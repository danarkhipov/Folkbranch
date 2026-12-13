import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

// Only the standalone, fictional demo has this worker. Never install it on an archive host.
export async function buildOfflineDemo(root) {
  const assets = {}
  for (const dir of ['atlas', 'browser-demo']) {
    for (const entry of (await readdir(join(root, dir), { recursive: true, withFileTypes: true })).filter(e => e.isFile())) {
      const file = join(entry.parentPath, entry.name)
      const bytes = await readFile(file)
      assets[file.slice(root.length)] = createHash('sha256').update(bytes).digest('hex')
    }
  }
  const version = createHash('sha256').update(JSON.stringify(assets)).digest('hex').slice(0, 16)
  const worker = await readFile('scripts/demo-worker.js', 'utf8')
  await writeFile(join(root, 'demo-sw.js'), worker.replace('/*ASSETS*/{}', JSON.stringify(assets)).replace('BUILD_ID', version))
}
