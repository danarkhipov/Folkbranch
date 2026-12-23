import { createHash } from 'node:crypto'
import { readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { FULL_OFFLINE } from '../lib/offline-flags.ts'

const digest = bytes => createHash('sha256').update(bytes).digest('hex')

// The order of the offline copy: 1, what the tree, the card, search, settings and history need; 2, every other window,
// the map and the middle size of the photos; 3, the photos as they were uploaded and alphabets the demo does not write in.
export function tierOf(path, essential) {
  if (/\.orig\.(jpg|webp|png)$/.test(path) || /\/(inter-|[\w-]+-(greek|vietnamese))[\w-]*\.woff2?$/.test(path)) return 3
  if (path.startsWith('/atlas/') || path.startsWith('/fonts/') || /\.medium\.webp$/.test(path)) return 2
  const name = path.slice(path.lastIndexOf('/') + 1)
  if (path.startsWith('/browser-demo/') && /\.js$/.test(name) && !path.includes('/seed/')) {
    const own = /^(entry|worker|sqlite3[\w-]*)\.js$/.test(name) || /^[a-z]{2}(-[A-Z]{2})?-[A-Z0-9]{8}\.js$/.test(name)
    return own || essential.has(name) ? 1 : 2
  }
  return 1
}

// Small static files travel in bounded groups. Keep the original URLs and hashes
// for runtime lookups, lazy requests and browsers without DecompressionStream.
// A group stays small so that what the visitor asks for never waits long behind it.
export async function buildOfflineDemo(root) {
  const assets = {}, packs = {}, groups = new Map(), tiers = {}, sizes = {}
  const list = join(root, 'browser-demo', 'essential.json')
  const essential = new Set(JSON.parse(await readFile(list, 'utf8').catch(() => '[]')))
  await rm(list, { force: true })
  async function flush(group) {
    const bytes = gzipSync(Buffer.concat(group.parts))
    const url = '/browser-demo/offline-' + digest(bytes).slice(0, 24) + '.bin'
    packs[url] = group.entries
    tiers[url] = group.tier
    sizes[url] = bytes.length
    await writeFile(join(root, url), bytes)
  }
  // The export fonts join the copy only with FULL_OFFLINE; without it they are served, and saving needs a connection.
  for (const dir of FULL_OFFLINE ? ['atlas', 'fonts', 'browser-demo'] : ['atlas', 'browser-demo']) {
    const entries = await readdir(join(root, dir), { recursive: true, withFileTypes: true })
    for (const entry of entries.filter(e => e.isFile())) {
      const file = join(entry.parentPath, entry.name)
      const path = file.slice(root.length)
      if (path.startsWith('/browser-demo/offline-')) continue
      const bytes = await readFile(file)
      assets[path] = digest(bytes)
      const tier = tierOf(path, essential), text = /\.(js|css|json)$/.test(path)
      if (!/\.(js|css|webp|jpg|png|woff2?|json)$/.test(path) || bytes.length > 512 * 1024 || path.endsWith('worker.js')) {
        tiers[path] = tier
        sizes[path] = /\.(webp|jpg|png|woff2?)$/.test(path) ? bytes.length : gzipSync(bytes).length
        continue
      }
      const language = path.match(/\/seed\/([^/]+)\//)?.[0] || path.match(/^\/browser-demo\/([a-z]{2}(?:-[A-Z]{2})?)-[A-Z0-9]{8}\.js$/)?.[1] || 'common'
      const key = tier + ':' + (text ? 'text' : 'binary') + ':' + language
      let group = groups.get(key)
      if (group && group.size + bytes.length > (text ? 512 : 192) * 1024) { await flush(group); group = null }
      if (!group) { group = { size: 0, entries: [], parts: [], tier }; groups.set(key, group) }
      group.entries.push([path, bytes.length])
      group.parts.push(bytes)
      group.size += bytes.length
    }
  }
  for (const group of groups.values()) await flush(group)
  const worker = await readFile('scripts/demo-worker.js', 'utf8')
  await writeFile(join(root, 'demo-sw.js'), worker.replace('/*ASSETS*/{}', JSON.stringify(assets))
    .replace('/*PACKS*/{}', JSON.stringify(packs)).replace('/*TIERS*/{}', JSON.stringify(tiers)).replace('/*SIZES*/{}', JSON.stringify(sizes))
    .replace('BUILD_ID', digest(JSON.stringify(assets)).slice(0, 16)))
}
