// Updating from the app, where the install can do it by itself: an install without Docker on one's own computer runs
// the same installer people paste, which swaps only the program folder and never the data folder. Everywhere else
// the owner is told the one step that updates that kind of install. Data first, always: before anything starts, a
// copy of the database is made, opened again and checked, and an update without a good copy does not start.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import { DATA_DIR, getDb } from './db'
import { type Actor, OpError, requireAccess, writeOut } from './ops/core'
import { tell } from './ops/settings'
import { updateStatus } from './update-check'
import { refuseInDemo } from './demo-mode'
import pkg from '../package.json'

export type InstallKind = 'local' | 'server' | 'windows' | 'docker' | 'railway' | 'render' | 'fly' | 'other'

/** The install folder of an install without Docker: the server runs from its app/ folder. */
const installDir = () => path.resolve(/*turbopackIgnore: true*/ process.cwd(), '..')

export function installKind(env: Record<string, string | undefined> = process.env): InstallKind {
  const dir = installDir()
  if (fs.existsSync(path.join(/*turbopackIgnore: true*/ dir, '.local'))) {
    if (fs.existsSync(path.join(/*turbopackIgnore: true*/ dir, 'folkbranch'))) return fs.existsSync(path.join(/*turbopackIgnore: true*/ dir, '.server')) ? 'server' : 'local'
    // install.ps1 keeps the Windows commands beside app/, not the shell one.
    if (fs.existsSync(path.join(/*turbopackIgnore: true*/ dir, 'folkbranch.cmd'))) return 'windows'
  }
  if (env.RAILWAY_PROJECT_ID) return 'railway'
  if (env.RENDER) return 'render'
  if (env.FLY_APP_NAME) return 'fly'
  if (fs.existsSync('/.dockerenv')) return 'docker'
  return 'other'
}

const REPO = 'https://raw.githubusercontent.com/danarkhipov/folkbranch'
/** The installer of the release being installed, so a newer main branch cannot change what this update does. */
const installerUrl = (version: string) => process.env.FOLKBRANCH_INSTALLER ?? `${REPO}/v${version}/install.sh`

const IMAGE = 'ghcr.io/danarkhipov/folkbranch'
const BUNDLES = 'https://github.com/danarkhipov/folkbranch/releases/download'
/** The Windows installer of a release, for the folder this install is in: without it, it would install into the home folder. */
const powershell = (version: string, bundle = '') => `$env:FOLKBRANCH_DIR='${installDir().replaceAll("'", "''")}'; ${bundle}irm ${REPO}/v${version}/install.ps1 | iex`
const quoted = (dir: string) => `"${dir.replace(/["\\$`]/g, '\\$&')}"`

/** The previous program stays in app.old until the new one has started; install.sh prints this same line when it does not. */
const fromAppOld = (sudo = '') => `cd ${quoted(installDir())} && test -d app.old && ${['./folkbranch stop', 'mv app app.failed', 'mv app.old app', 'cp app/folkbranch .', './folkbranch start'].map((c) => sudo + c).join(' && ')}`

export type Back = { text: string; command?: string; note?: string }

/** The way back when the new version does not start: what to run, and what became of the data. Says only what really happens. */
function backHow(kind: InstallKind): Back | undefined {
  const current = pkg.version
  const appOld = () => tell('The previous version stays in the app.old folder until the new one has started. This command brings it back, and the data stays as it is:')
  // Only the button makes a copy before it starts; elsewhere the app copies the database itself only before a migration.
  const ownCopy = () => tell('An update here makes a copy of the database only when the new version changes it. For a copy of your own, download one first: Settings → Data and backups → Download a full copy.')
  switch (kind) {
    case 'local': return { text: appOld(), command: fromAppOld(), note: tell('Before updating, the button saves a copy of the database in data/backups/before-update in the install folder: records, not photos. Use it only if the previous version cannot open the archive.') }
    case 'server': return { text: appOld(), command: fromAppOld('sudo '), note: ownCopy() }
    // The running version's own archive: it works even when the app.old folder install.ps1 keeps is gone. Releases have no ARM one.
    case 'windows': return { text: tell('This installs version {current} again; the data folder stays as it is:').replace('{current}', current), command: `${powershell(current, `$env:FOLKBRANCH_BUNDLE='${BUNDLES}/v${current}/folkbranch-win32-x64.zip'; `)}; Remove-Item env:FOLKBRANCH_BUNDLE`, note: ownCopy() }
    case 'docker': return { text: tell('This starts version {current} again on the same data. It holds until the next docker compose up without this setting:').replace('{current}', current), command: `FOLKBRANCH_IMAGE=${IMAGE}:${current} docker compose up -d`, note: ownCopy() }
    case 'railway': return { text: tell('In Railway: Deployments, then ⋯ on the last working deployment, then Rollback.'), note: ownCopy() }
    case 'render': return { text: tell('In Render: Deploys → Rollback on the last working deploy. This turns auto-deploy off. With the ready image, set it to {image} instead.').replace('{image}', `${IMAGE}:${current}`), note: ownCopy() }
    case 'fly': return { text: tell('Run fly releases --image, then fly deploy --image with the image of the previous release.'), note: ownCopy() }
  }
  return undefined
}

/** What the owner can do to update this kind of install. */
export function updateHow(kind: InstallKind, version: string, env: Record<string, string | undefined> = process.env) {
  return { ...forward(kind, version, env), back: backHow(kind) }
}

/**
 * Hosting platforms build the person's own copy of the code or pull the ready image: repeating the last deploy brings
 * nothing new. Railway names the commit only for a service built from a repository (docs/DEPLOY.md).
 */
function hostSteps(kind: 'railway' | 'render', version: string, env: Record<string, string | undefined>) {
  const steps = kind === 'render'
    ? [
        tell('If Render builds from your copy of the repository: first update the copy to {version} (on GitHub: Sync fork; without a fork, pull from danarkhipov/folkbranch and push). If no deploy starts by itself, choose Manual Deploy → Deploy latest commit.'),
        tell('If the service runs the ready image {image}: Manual Deploy → Deploy latest reference.').replace('{image}', `${IMAGE}:latest`),
      ]
    : env.RAILWAY_GIT_COMMIT_SHA
      ? [tell('Railway builds from your copy of the repository, so first update the copy to {version} (on GitHub: Sync fork; without a fork, pull from danarkhipov/folkbranch and push). If no deploy starts by itself, press Cmd+K and choose Deploy Latest Commit. Redeploy only repeats the code you already run.')]
      : [
          tell('With the ready image (the Railway template): open the service, then Settings, and press the update button. It can take a few hours to appear after a release.'),
          tell('Deployed with railway up: bring your folder to {version} (git pull), then run railway up. Redeploy only repeats the code you already run.'),
        ]
  return steps.join('\n').replaceAll('{version}', version)
}

function forward(kind: InstallKind, version: string, env: Record<string, string | undefined>) {
  const paste = `curl -fsSL ${REPO}/v${version}/install.sh | sh`
  switch (kind) {
    case 'local': return { kind, button: process.env.FOLKBRANCH_SELF_UPDATE !== 'off', command: paste }
    case 'server': return { kind, button: false, command: `curl -fsSL ${REPO}/v${version}/install.sh | sudo sh -s -- --server` }
    case 'windows': return { kind, button: false, intro: tell('To update, open PowerShell on the computer where the archive is installed and run this:'), command: powershell(version) }
    case 'docker': return { kind, button: false, command: 'docker compose pull && docker compose up -d', steps: tell('Run it in the folder that holds docker-compose.yml. On a panel such as Coolify, redeploy from the panel.') }
    case 'railway': case 'render': return { kind, button: false, steps: hostSteps(kind, version, env) }
    case 'fly': return { kind, button: false, steps: tell('fly deploy from an updated copy of the repository') }
    default: return { kind, button: false, command: paste }
  }
}

const backupsDir = () => path.join(/*turbopackIgnore: true*/ DATA_DIR, 'backups', 'before-update')
const KEEP = 5

/** A copy of the database, opened again and checked: a copy that cannot be read is no copy. */
export async function backupBeforeUpdate(version: string) {
  const name = `${new Date().toISOString().slice(0, 16).replace(':', '-')}-to-${version}`
  const target = path.join(/*turbopackIgnore: true*/ backupsDir(), name)
  fs.mkdirSync(target, { recursive: true })
  const file = path.join(/*turbopackIgnore: true*/ target, 'family.db')
  const live = getDb().$client
  // Pages being edited together are written first, as for every other copy (lib/ops/auto-backup.ts).
  writeOut()
  await live.backup(file)
  const copy = new Database(file, { readonly: true })
  try {
    const ok = (copy.pragma('integrity_check', { simple: true }) as string) === 'ok'
    const count = (db: Database.Database) => (db.prepare('select count(*) as n from persons').get() as { n: number }).n
    if (!ok || count(copy) !== count(live)) throw new Error('the copy does not match the database')
  } catch (e) {
    copy.close()
    fs.rmSync(target, { recursive: true, force: true })
    throw new OpError(500, `${tell('Could not make a checked copy of the database, so the update did not start')}: ${(e as Error).message}`)
  }
  copy.close()
  const all = fs.readdirSync(backupsDir()).sort()
  for (const old of all.slice(0, Math.max(0, all.length - KEEP))) fs.rmSync(path.join(/*turbopackIgnore: true*/ backupsDir(), old), { recursive: true, force: true })
  return path.relative(DATA_DIR, file)
}

const lockFile = () => path.join(/*turbopackIgnore: true*/ installDir(), 'update.lock')
/** Whether an update started from the app is still running: the installer removes the lock when it ends, well or not. */
export const updateRunning = () => fs.existsSync(lockFile())

/**
 * The installer is fetched whole, looked at, and only then run: a download cut short, or a page served in its place (a
 * Wi-Fi sign-in screen), runs nothing. It still arrives on stdin, as the pasted command gives it. This checks that the
 * file is whole, not who wrote it: releases are not signed yet.
 */
const RUN_INSTALLER = `f="$DIR/update.installer"; curl -fsSL "$INSTALLER" -o "$f" && head -n 1 "$f" | grep -q '^#!/bin/sh' && sh -n "$f" && sh -s -- --dir "$DIR" < "$f" || echo 'The update did not run: the installer could not be fetched whole, or it failed.'; rm -f "$f" "$DIR/update.lock"`

/** Starts the update and returns at once: the installer stops this server, swaps the program and starts it again. */
export async function applyUpdate(actor: Actor, run = spawn) {
  refuseInDemo()
  requireAccess(actor, 'server.manage')
  const status = await updateStatus(actor)
  if (!status.newer || !status.latest) throw new OpError(409, tell('There is no newer version'))
  const how = updateHow(installKind(), status.latest)
  if (!how.button) throw new OpError(409, tell('This install is not updated from the app'))
  const lock = lockFile()
  // Reserve the update before the first asynchronous backup operation.
  const reserve = () => fs.writeFileSync(lock, status.latest!, { flag: 'wx' })
  try {
    reserve()
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    const prior = fs.lstatSync(lock, { throwIfNoEntry: false })
    if (prior) {
      if (!prior.isFile() || Date.now() - prior.mtimeMs < 15 * 60_000) throw new OpError(409, tell('An update is already running'))
      fs.unlinkSync(lock)
    }
    reserve()
  }
  try {
    const backup = await backupBeforeUpdate(status.latest)
    const dir = installDir()
    fs.mkdirSync(path.join(/*turbopackIgnore: true*/ dir, 'logs'), { recursive: true })
    const log = fs.openSync(path.join(/*turbopackIgnore: true*/ dir, 'logs', 'update.log'), 'a')
    try {
      // Its own session, so it lives on when the installer stops this server.
      const child = run('sh', ['-c', RUN_INSTALLER], {
        cwd: dir, detached: true, stdio: ['ignore', log, log],
        env: { ...process.env, INSTALLER: installerUrl(status.latest), DIR: dir },
      })
      child.unref()
    } finally {
      fs.closeSync(log)
    }
    return { started: true, version: status.latest, backup }
  } catch (error) {
    fs.rmSync(lock, { force: true })
    throw error
  }
}
