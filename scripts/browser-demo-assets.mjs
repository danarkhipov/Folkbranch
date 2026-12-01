// The same migration files and hashes used by the installed server, packaged
// for a browser worker that cannot read the server's filesystem.
import { mkdir, writeFile } from 'node:fs/promises'
import { readMigrationFiles } from 'drizzle-orm/migrator'

const migrations = readMigrationFiles({ migrationsFolder: 'drizzle' })
await mkdir('public/browser-demo', { recursive: true })
await writeFile('public/browser-demo/migrations.json', JSON.stringify(migrations))
