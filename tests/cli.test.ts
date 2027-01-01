import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { getDb, MEDIA_DIR, schema } from '../lib/db'
import { dispatch } from '../lib/ops/proposals'
import { actorFromToken, createToken } from '../lib/ops/tokens'

getDb()
const family = (...args: string[]) => execFileSync(process.execPath, ['scripts/folkbranch.mjs', ...args], { encoding: 'utf8', env: { ...process.env, BETTER_AUTH_URL: 'https://family.test' } })

describe('server commands', () => {
  it('make a token the app accepts, and cut it off', () => {
    const made = JSON.parse(family('token', 'create', '--name', 'cli-bot', '--role', 'editor', '--days', '7', '--json'))
    expect(made.url).toBe('https://family.test/api/mcp')
    expect(actorFromToken(made.token)).toMatchObject({ role: 'editor' })
    const id = family('token', 'list').split('\n').find((l) => l.includes('cli-bot'))!.split(' ')[0]
    family('token', 'revoke', id)
    expect(actorFromToken(made.token)).toBeNull()
  })

  it('give a token the same term as the app does, and none only when asked', () => {
    const DAY = 86_400_000
    const days = (name: string) => { const e = getDb().select().from(schema.apiTokens).where(eq(schema.apiTokens.name, name)).get()!.expiresAt; return e && Math.round((e - Date.now()) / DAY) }
    const out = JSON.parse(family('token', 'create', '--name', 'cli-usual', '--role', 'editor', '--json'))
    family('token', 'create', '--name', 'cli-forever', '--no-expiry')
    const owner = { userId: 'o', name: 'O', role: 'owner' as const, personId: null }
    createToken(owner, { name: 'app-usual', role: 'reader', review: true })
    createToken(owner, { name: 'app-forever', role: 'reader', review: true, expiresInDays: null })
    expect([days('cli-usual'), days('app-usual'), days('cli-forever'), days('app-forever')]).toEqual([90, 90, null, null])
    expect(out.expires).toBe(new Date(Date.now() + 90 * DAY).toISOString().slice(0, 10))
    for (const bad of [['--days', '0'], ['--days', 'soon'], ['--days', '5', '--no-expiry']]) expect(() => family('token', 'create', '--name', 'cli-bad', ...bad)).toThrow()
    expect(getDb().select().from(schema.apiTokens).where(eq(schema.apiTokens.name, 'cli-bad')).get()).toBeUndefined()
  })

  it('reject what a revoked token left for review', async () => {
    const made = JSON.parse(family('token', 'create', '--name', 'cli-gone', '--role', 'editor', '--json'))
    const bot = actorFromToken(made.token)!
    await dispatch(bot, 'create_person', { person: { givenName: 'Черновик', deathDate: '1900' } })
    family('token', 'revoke', bot.tokenId!)
    expect(getDb().select().from(schema.proposals).where(eq(schema.proposals.authorId, bot.tokenId!)).get()).toMatchObject({ status: 'rejected', resolvedBy: 'cli' })
  })

  it('run from a folder with nothing of the app but its database driver, as in the Docker image', () => {
    // What the image and the bundle copy beside the command is every file of ours it asks for.
    const command = fs.readFileSync('scripts/folkbranch.mjs', 'utf8')
    const own = [...command.matchAll(/from '\.\/([\w-]+\.mjs)'/g)].map((m) => m[1])
    expect(own).toContain('grant-token.mjs')
    for (const f of own) {
      expect(fs.readFileSync('Dockerfile', 'utf8')).toContain(`scripts/${f}`)
      expect(fs.readFileSync('scripts/make-bundle.mjs', 'utf8')).toContain(`'${f}'`)
    }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cli-alone-'))
    for (const f of ['folkbranch.mjs', ...own]) fs.copyFileSync(path.join('scripts', f), path.join(dir, f))
    fs.mkdirSync(path.join(dir, 'node_modules'))
    fs.symlinkSync(fs.realpathSync('node_modules/better-sqlite3'), path.join(dir, 'node_modules/better-sqlite3'))
    const out = execFileSync(process.execPath, [path.join(dir, 'folkbranch.mjs'), 'token', 'create', '--name', 'alone', '--json'], { cwd: dir, encoding: 'utf8', env: { ...process.env } })
    expect(actorFromToken(JSON.parse(out).token)).toMatchObject({ role: 'reader' })
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('print a ready command for Claude Code', () => {
    expect(family('token', 'create', '--name', 'reader-bot')).toContain('claude mcp add --transport http folkbranch https://family.test/api/mcp')
  })

  it('report the archive', () => {
    expect(family('doctor')).toContain('People:')
  })
})

describe('backup', () => {
  const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'fb-backup-'))
  fs.writeFileSync(path.join(MEDIA_DIR, 'onePhoto01.orig.jpg'), 'x')

  it('takes its final name only with the database and the photos in it', () => {
    const into = dir()
    family('backup', into)
    const [made] = fs.readdirSync(into)
    expect(made).toMatch(/^folkbranch-[\dT-]+$/)
    expect(fs.existsSync(path.join(into, made, 'family.db'))).toBe(true)
    expect(fs.readdirSync(path.join(into, made, 'media'))).toContain('onePhoto01.orig.jpg')
  })

  it('a backup killed while copying the photos keeps a name that says so, and the next one points at it', () => {
    const into = dir()
    // The process is ended at the moment it starts on the photos, as a stopped container would end it.
    const kill = path.join(dir(), 'kill.mjs')
    fs.writeFileSync(kill, "import fs from 'node:fs'\nfs.cpSync = () => process.kill(process.pid, 'SIGKILL')\n")
    const cut = spawnSync(process.execPath, ['--import', kill, 'scripts/folkbranch.mjs', 'backup', into], { encoding: 'utf8' })
    expect(cut.signal).toBe('SIGKILL')
    const [left] = fs.readdirSync(into)
    expect(left).toMatch(/\.unfinished$/)
    expect(family('backup', into)).toContain(`Not a whole copy (a backup that did not finish): ${path.join(into, left)}`)
  })
})
