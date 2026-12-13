import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const digest = bytes => createHash('sha256').update(bytes).digest('hex')

// Small static files travel in bounded groups. Keep the original URLs and hashes
// for runtime lookups, lazy requests and browsers without DecompressionStream.
export async function buildOfflineDemo(root) {
  const assets = {}, packs = {}, groups = new Map()
  async function flush(group) {
    const bytes = gzipSync(Buffer.concat(group.parts))
    const url = '/browser-demo/offline-' + digest(bytes).slice(0, 24) + '.bin'
    packs[url] = group.entries
    await writeFile(join(root, url), bytes)
  }
  for (const dir of ['atlas', 'browser-demo']) {
    const entries = await readdir(join(root, dir), { recursive: true, withFileTypes: true })
    for (const entry of entries.filter(e => e.isFile())) {
      const file = join(entry.parentPath, entry.name)
      const path = file.slice(root.length)
      if (path.startsWith('/browser-demo/offline-')) continue
      const bytes = await readFile(file)
      assets[path] = digest(bytes)
      if (!/\.(js|css|webp|jpg|png|woff2?|json)$/.test(path) || bytes.length > 512 * 1024 || path.endsWith('worker.js')) continue
      const key = path.match(/\/seed\/([^/]+)\//)?.[0] || path.match(/^\/browser-demo\/([a-z]{2}(?:-[A-Z]{2})?)-[A-Z0-9]{8}\.js$/)?.[1] || 'common'
      let group = groups.get(key)
      if (group && group.size + bytes.length > 1024 * 1024) { await flush(group); group = null }
      if (!group) { group = { size: 0, entries: [], parts: [] }; groups.set(key, group) }
      group.entries.push([path, bytes.length])
      group.parts.push(bytes)
      group.size += bytes.length
    }
  }
  for (const group of groups.values()) await flush(group)
  const worker = await readFile('scripts/demo-worker.js', 'utf8')
  await writeFile(join(root, 'demo-sw.js'), worker.replace('/*ASSETS*/{}', JSON.stringify(assets))
    .replace('/*PACKS*/{}', JSON.stringify(packs)).replace('BUILD_ID', digest(JSON.stringify(assets)).slice(0, 16)))
}
