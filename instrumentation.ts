// Says on start how to claim an empty instance, since nobody can sign in to read it anywhere else.
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const { hasUsers } = await import('./lib/ops/settings')
  const { setupCode } = await import('./lib/setup-code')
  const { sweepOrphanFiles } = await import('./lib/ops/media')
  sweepOrphanFiles().then((n) => { if (n) console.log(`Removed ${n} files left by an interrupted upload.`) }).catch(console.error)
  const { sweepAttachments } = await import('./lib/agent/attachments')
  sweepAttachments().catch(console.error)
  const { sweepArchiveLeftovers } = await import('./lib/ops/archive')
  sweepArchiveLeftovers().catch(console.error)
  const { tidyDatabase } = await import('./lib/db')
  setInterval(tidyDatabase, 6 * 60 * 60 * 1000).unref()
  // A daily copy of the database, checked each hour; the first a few minutes after start, once things are quiet.
  const { autoBackupOn, runAutoBackup } = await import('./lib/ops/auto-backup')
  if (autoBackupOn()) {
    const tick = () => runAutoBackup().catch((e) => console.error('Daily copy failed:', e))
    setTimeout(tick, 5 * 60 * 1000).unref()
    setInterval(tick, 60 * 60 * 1000).unref()
  }
  // Anonymous install counting: only when the owner chose it; checked again at each tick. See docs/PRIVACY.md.
  ;(await import('./lib/stats')).startStatsTimer()
  // An open page keeps a live line, and the server would wait for it before stopping: an update or a restart would hang.
  const { closeAll, writeOut } = await import('./lib/live')
  // Pages edited together are written to the archive first: what was typed a moment ago is in the page, not only in its log.
  for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, () => { writeOut(); closeAll() })
  // A demo copy makes its own owner and family, so nobody meets the setup screen.
  const { demoOn } = await import('./lib/demo-mode')
  if (demoOn() && !hasUsers()) await (await import('./lib/demo-seed')).seedDemo()
  // Developer sign-in: one line that says whether it is on, so nobody is surprised either way. See lib/dev-login.ts.
  const line = (await import('./lib/dev-login')).devLoginStartupLine()
  if (line) (line.level === 'warn' ? console.warn : console.log)(line.text)
  if (hasUsers()) return
  const code = setupCode()
  const { publicOrigins, publicUrl } = await import('./lib/public-url')
  const base = publicUrl()
  if (process.env.RAILWAY_PROJECT_ID && !publicOrigins().length) console.log('This service has no public address yet. In Railway: Settings → Networking → Generate Domain, then redeploy.')
  console.log(`\nFolkbranch is empty. Claim it here:\n  ${base}/setup${code ? `?code=${code}` : ''}\n`)
}
