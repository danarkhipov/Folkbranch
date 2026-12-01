// The same migration files and hashes used by the installed server, packaged
// for a browser worker that cannot read the server's filesystem.
import { copyFile, mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { build } from 'esbuild'
import { readMigrationFiles } from 'drizzle-orm/migrator'

const migrations = readMigrationFiles({ migrationsFolder: 'drizzle' })
await mkdir('public/browser-demo', { recursive: true })
await writeFile('public/browser-demo/migrations.json', JSON.stringify(migrations))
const require = createRequire(import.meta.url)
const sqliteWasm = require.resolve('@sqlite.org/sqlite-wasm/sqlite3.wasm')
await copyFile(sqliteWasm, 'public/browser-demo/sqlite3.wasm')
// SQLite probes its OPFS VFS implementations while initializing, even when
// this demo ultimately opens the SAH pool. Keep its companion worker nearby.
await copyFile(path.join(path.dirname(sqliteWasm), 'sqlite3-opfs-async-proxy.js'), 'public/browser-demo/sqlite3-opfs-async-proxy.js')

// The same operations are bundled with worker-only implementations of their
// platform boundaries; the normal server build keeps its existing imports.
const root = process.cwd()
const workerFile = (file) => path.join(root, 'lib/browser-demo', file)
await build({
  entryPoints: ['lib/browser-demo/worker.ts'],
  bundle: true,
  platform: 'browser',
  format: 'esm',
  outfile: 'public/browser-demo/worker.js',
  plugins: [{ name: 'browser-platform', setup(builder) {
    builder.onResolve({ filter: /^node:async_hooks$/ }, () => ({ path: workerFile('worker-context.ts') }))
    builder.onResolve({ filter: /^\.\.?\// }, (args) => {
      const resolved = path.resolve(args.resolveDir, args.path)
      if (resolved === path.join(root, 'lib/db')) return { path: workerFile('runtime-db.ts') }
      if (resolved === path.join(root, 'lib/demo-mode')) return { path: workerFile('demo-limits.ts') }
      return undefined
    })
  } }],
})
