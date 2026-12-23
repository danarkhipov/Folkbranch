// The same migration files and hashes used by the installed server, packaged
// for a browser worker that cannot read the server's filesystem.
import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { build } from 'esbuild'
import { readMigrationFiles } from 'drizzle-orm/migrator'

const migrations = readMigrationFiles({ migrationsFolder: 'drizzle' })
const outdir = path.resolve(process.argv[2] ?? 'public/browser-demo')
await mkdir(outdir, { recursive: true })
await writeFile(path.join(outdir, 'migrations.json'), JSON.stringify(migrations))
const require = createRequire(import.meta.url)
const sqliteWasm = require.resolve('@sqlite.org/sqlite-wasm/sqlite3.wasm')
await copyFile(sqliteWasm, path.join(outdir, 'sqlite3.wasm'))
// SQLite probes its OPFS VFS implementations while initializing, even when
// this demo ultimately opens the SAH pool. Keep its companion worker nearby.
const proxy = 'sqlite3-opfs-async-proxy.js'
const bytes = await readFile(path.join(path.dirname(sqliteWasm), proxy))
const proxyName = proxy.replace('.js', '.' + createHash('sha256').update(bytes).digest('hex').slice(0,12) + '.js')
await writeFile(path.join(outdir, proxyName), bytes)

// The same operations are bundled with worker-only implementations of their
// platform boundaries; the normal server build keeps its existing imports.
const root = process.cwd()
const workerFile = (file) => path.join(root, 'lib/browser-demo', file)
await build({
  entryPoints: ['lib/browser-demo/worker.ts'],
  bundle: true, minify: true,
  platform: 'browser',
  format: 'esm',
  outfile: path.join(outdir, 'worker.js'),
  plugins: [{ name: 'browser-platform', setup(builder) {
    // A namespace import lets esbuild remove unused Zod locales in the browser worker.
    builder.onLoad({ filter: /\.tsx?$/ }, async (args) => {
      if (!args.path.startsWith(root + '/lib/')) return
      const source = await readFile(args.path, 'utf8')
      const changed = source.replace(/import \{ z \} from (['"])zod\1/g, "import * as z from 'zod'")
      if (changed !== source) return { contents: changed, loader: args.path.endsWith('.tsx') ? 'tsx' : 'ts', resolveDir: path.dirname(args.path) }
    })
    builder.onResolve({ filter: /^node:crypto$/ }, () => ({ path: workerFile('worker-crypto.ts') }))
    builder.onResolve({ filter: /^node:async_hooks$/ }, () => ({ path: workerFile('worker-context.ts') }))
    builder.onResolve({ filter: /^\.\.?\// }, (args) => {
      const resolved = path.resolve(args.resolveDir, args.path)
      if (resolved === path.join(root, 'lib/db')) return { path: workerFile('runtime-db.ts') }
      if (resolved === path.join(root, 'lib/demo-mode')) return { path: workerFile('demo-limits.ts') }
      return undefined
    })
  } }],
})

// SQLite constructs this URL itself, outside esbuild's import graph.
const bundle = path.join(outdir, 'worker.js')
const code = await readFile(bundle, 'utf8')
if (!code.includes(proxy)) throw new Error('SQLite companion worker URL changed')
await writeFile(bundle, code.replaceAll(proxy, proxyName))
