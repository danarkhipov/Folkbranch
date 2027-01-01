#!/usr/bin/env node
// Access from the server's own command line, for when there is no browser at hand:
// connect an agent, get back in as the owner, or take a backup. Writes straight to the database,
// so it works whoever is signed in. Keep it small: everything else belongs in the app.
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import { DEFAULT_TOKEN_DAYS, endTokens, grantToken, tokenHash } from './grant-token.mjs'

// A platform's shell opens as root, and a file made by root would lock the running app out of it.
// Outside a container there may be no such user, and root is simply who installed it.
if (process.getuid?.() === 0) { try { process.setgid('node'); process.setuid('node') } catch {} }
const DATA_DIR = path.resolve(process.env.RAILWAY_VOLUME_MOUNT_PATH || process.env.DATA_DIR || './data')
const dbFile = path.join(DATA_DIR, 'family.db')
const newId = () => randomBytes(9).toString('base64url')
const DAY = 86_400_000

function fail(message) {
  console.error(message)
  process.exit(1)
}

function open(readonly = false) {
  if (!fs.existsSync(dbFile)) fail(`No archive at ${dbFile}. Start the app once first.`)
  const db = new Database(dbFile, { readonly })
  db.pragma('busy_timeout = 5000')
  return db
}

function parse(args) {
  const out = { _: [] }
  for (let i = 0; i < args.length; i++) {
    if (!args[i].startsWith('--')) out._.push(args[i])
    else if (args[i + 1] && !args[i + 1].startsWith('--')) out[args[i].slice(2)] = args[++i]
    else out[args[i].slice(2)] = true
  }
  return out
}

const baseUrl = () => process.env.BETTER_AUTH_URL || (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : `http://localhost:${process.env.PORT || 3000}`)

function tokenCreate(o) {
  const name = o.name || o._[0]
  if (!name) fail('Usage: token create --name my-agent [--role reader|editor] [--direct] [--days 90 | --no-expiry]')
  const role = o.role || 'reader'
  if (!['reader', 'editor'].includes(role)) fail('--role must be reader or editor')
  if (o['no-expiry'] && o.days !== undefined) fail('Give either --days or --no-expiry')
  let made
  try {
    made = grantToken(open(), { name, role, review: !o.direct, expiresInDays: o['no-expiry'] ? null : o.days === undefined ? undefined : Number(o.days), createdBy: 'cli' })
  } catch (e) {
    fail(`Not made: ${e.message}.`)
  }
  const { token, expiresAt } = made
  const ends = expiresAt ? new Date(expiresAt).toISOString().slice(0, 10) : null
  const url = `${baseUrl()}/api/mcp`
  if (o.json) return console.log(JSON.stringify({ token, url, role, review: !o.direct, expires: ends }))
  console.log(`Token for "${name}" (${role}${role === 'editor' ? (o.direct ? ', writes apply at once; deleting, changing many at once and imports wait for review' : ', writes wait for review') : ''}). Shown once, keep it safe.`)
  console.log(ends ? `It works until ${ends}.\n` : 'It has no expiry: revoke it when it is no longer needed.\n')
  console.log(`  ${token}\n`)
  console.log('Claude Code:\n')
  console.log(`  claude mcp add --transport http folkbranch ${url} --header "Authorization: Bearer ${token}"\n`)
  console.log('Cursor, Windsurf and any other MCP client:\n')
  console.log(JSON.stringify({ mcpServers: { folkbranch: { type: 'http', url, headers: { Authorization: `Bearer ${token}` } } } }, null, 2).replace(/^/gm, '  '))
  console.log('\nCodex:\n')
  console.log(`  export FOLKBRANCH_TOKEN=${token}`)
  console.log(`  codex mcp add folkbranch --url ${url} --bearer-token-env-var FOLKBRANCH_TOKEN`)
}

function tokenList() {
  const rows = open(true).prepare('select id, name, role, review, last_used_at u, expires_at e from api_tokens where revoked_at is null order by created_at desc').all()
  if (!rows.length) return console.log('No tokens.')
  for (const r of rows) {
    const expired = r.e && r.e < Date.now()
    console.log(`${r.id}  ${r.name}  ${r.role}${r.role === 'editor' && !r.review ? ' direct' : ''}  last used: ${r.u ? new Date(r.u).toISOString().slice(0, 10) : 'never'}${r.e ? `  ${expired ? 'EXPIRED' : 'expires'}: ${new Date(r.e).toISOString().slice(0, 10)}` : ''}`)
  }
}

function tokenRevoke(o) {
  const id = o._[0]
  if (!id) fail('Usage: token revoke <id>  (ids come from token list)')
  const db = open()
  const { ended, files } = db.transaction(() => endTokens(db, [id], 'cli'))()
  if (!ended) fail(`No active token ${id}.`)
  // Photos and recordings it had sent for review: nothing will use them now.
  const media = path.join(DATA_DIR, 'media')
  for (const f of files.length && fs.existsSync(media) ? fs.readdirSync(media) : []) if (files.some((x) => f.startsWith(`${x}.`))) fs.rmSync(path.join(media, f), { force: true })
  console.log('Revoked. Edits it left waiting for review were rejected.')
}

/** Gets the owner back in: a one-time link, the same kind an invitation uses. */
function loginLink(atOnce) {
  const db = open()
  const owner = db.prepare("select id, name from user where role = 'owner' limit 1").get()
  if (!owner) fail('Nobody has claimed this archive yet: open /setup.')
  const token = randomBytes(24).toString('base64url')
  const now = Date.now()
  db.prepare('insert into invites (id, token_hash, name, role, user_id, created_by, created_at, expires_at) values (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(newId(), tokenHash(token), owner.name, 'owner', owner.id, 'cli', now, now + DAY)
  console.log(`One-time sign-in link for ${owner.name}, valid for a day:\n\n  ${baseUrl()}/invite/${token}${atOnce ? '?go=1' : ''}`)
}

/** A copy takes its final name only when the database and every photo are in it: a folder still ending in this is not a backup. */
const UNFINISHED = '.unfinished'

async function backup(o) {
  const dir = path.resolve(o._[0] || path.join(DATA_DIR, 'backups'))
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const source = open(true)
  fs.mkdirSync(dir, { recursive: true })
  const left = fs.readdirSync(dir).filter((n) => n.startsWith('folkbranch-') && n.endsWith(UNFINISHED))
  let target = path.join(dir, `folkbranch-${stamp}`)
  for (let n = 2; fs.existsSync(target) || fs.existsSync(target + UNFINISHED); n++) target = path.join(dir, `folkbranch-${stamp}-${n}`)
  const part = target + UNFINISHED
  fs.mkdirSync(part)
  try {
    // A consistent copy, safe while the app is running.
    await source.backup(path.join(part, 'family.db'))
    const media = path.join(DATA_DIR, 'media')
    if (fs.existsSync(media)) fs.cpSync(media, path.join(part, 'media'), { recursive: true })
    fs.renameSync(part, target)
  } catch (e) {
    fs.rmSync(part, { recursive: true, force: true })
    fail(`The backup did not finish: ${e.message}`)
  }
  console.log(`Backup written to ${target}`)
  for (const n of left) console.log(`Not a whole copy (a backup that did not finish): ${path.join(dir, n)}. Delete it, unless a backup is running right now.`)
}

/** The app's version, from the package beside this script (the image and the bundles) or above it (a clone). */
function version() {
  for (const at of ['./package.json', '../package.json']) {
    try {
      const found = JSON.parse(fs.readFileSync(new URL(at, import.meta.url), 'utf8')).version
      if (found) return found
    } catch {}
  }
  return '(unknown)'
}

function doctor() {
  const db = open(true)
  const n = (t) => db.prepare(`select count(*) n from ${t}`).get().n
  // What to send along with a question: nothing here names anyone.
  console.log(`System:  Folkbranch ${version()}, ${process.platform} ${process.arch}, Node ${process.versions.node}`)
  try {
    const { bavail, blocks, bsize } = fs.statfsSync(DATA_DIR)
    const gb = (n) => (n * bsize / 1024 ** 3).toFixed(1)
    console.log(`Disk:    ${gb(bavail)} GB free of ${gb(blocks)}`)
  } catch {}
  console.log(`Data:    ${DATA_DIR}`)
  console.log(`Address: ${baseUrl()}${process.env.BETTER_AUTH_URL ? '' : '  (BETTER_AUTH_URL is not set)'}`)
  console.log(`People:  ${n('persons')}`)
  console.log(`Users:   ${n('user')}`)
  console.log(`Tokens:  ${db.prepare('select count(*) n from api_tokens where revoked_at is null').get().n} active`)
  console.log(`Drafts:  ${db.prepare("select count(*) n from proposals where status = 'pending'").get().n} waiting for review`)
}

const HELP = `Folkbranch, server commands

  token create --name NAME [--role reader|editor] [--direct] [--days N | --no-expiry] [--json]
                     Connect an agent. Readers never see living relatives. Editors'
                     writes wait for review unless you pass --direct; with it,
                     deleting, changing many at once and imports still wait.
                     It works for ${DEFAULT_TOKEN_DAYS} days unless you say otherwise.
  token list         Tokens that are still active
  token revoke ID    Cut a token off at once and reject what it left for review
  login-link [--now] A one-time sign-in link for the owner; --now signs in on opening, for this computer only
  backup [DIR]       A consistent copy of the database and photos. A folder ending in .unfinished is not one
  doctor             Where the data is and what is in it
`

const [cmd, sub, ...rest] = process.argv.slice(2)
if (cmd === 'token' && sub === 'create') tokenCreate(parse(rest))
else if (cmd === 'token' && sub === 'list') tokenList()
else if (cmd === 'token' && sub === 'revoke') tokenRevoke(parse(rest))
else if (cmd === 'login-link') loginLink(sub === '--now')
else if (cmd === 'backup') await backup(parse([sub, ...rest].filter(Boolean)))
else if (cmd === 'doctor') doctor()
else { console.log(HELP); if (cmd && cmd !== 'help' && cmd !== '--help') process.exit(1) }
