// What the server does as it starts (instrumentation.ts). A file of its own, so the edge build never traces what it loads.
export async function startServer() {
  // An open page keeps a live line, and the server would wait for it before stopping: an update or a restart would hang.
  const { closeAll, writeOut } = await import('./live')
  // Pages edited together are written to the archive first: what was typed a moment ago is in the page, not only in its log.
  for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, () => { writeOut(); closeAll() })
  // An archive that cannot be opened must not take the whole server down with it: /api/health says 503 and every page says
  // what to do (app/layout.tsx). The rest of the start waits until it opens.
  const { archiveTrouble } = await import('./db')
  const trouble = archiveTrouble()
  if (!trouble) return start().catch(console.error)
  const { TROUBLE_WORDS } = await import('./archive-trouble')
  console.error(`\nFolkbranch cannot open the archive (${trouble}). ${TROUBLE_WORDS[trouble].join(' ')}\n`)
  const again = setInterval(() => {
    if (archiveTrouble()) return
    clearInterval(again)
    console.log('The archive is open now.')
    start().catch(console.error)
  }, 10_000)
  again.unref()
}

/** Everything the start does with an open archive. */
async function start() {
  const { hasUsers } = await import('./ops/settings')
  const { setupCode } = await import('./setup-code')
  const { sweepOrphanFiles } = await import('./ops/media')
  sweepOrphanFiles().then((n) => { if (n) console.log(`Set aside ${n} photo files no record points at (kept in media-orphans, and returned if a database knows them).`) }).catch(console.error)
  const { sweepAttachments } = await import('./agent/attachments')
  sweepAttachments().catch(console.error)
  const { sweepArchiveLeftovers } = await import('./ops/archive')
  sweepArchiveLeftovers().catch(console.error)
  const { tidyDatabase } = await import('./db')
  setInterval(tidyDatabase, 6 * 60 * 60 * 1000).unref()
  // A daily copy of the database, checked each hour; the first a few minutes after start, once things are quiet.
  const { autoBackupOn, runAutoBackup } = await import('./ops/auto-backup')
  if (autoBackupOn()) {
    const tick = () => runAutoBackup().catch((e) => console.error('Daily copy failed:', e))
    setTimeout(tick, 5 * 60 * 1000).unref()
    setInterval(tick, 60 * 60 * 1000).unref()
  }
  const { runFullBackup } = await import('./ops/offsite')
  const full = () => runFullBackup().catch(() => console.error('Full backup schedule unavailable'))
  setTimeout(full, 60000).unref()
  setInterval(full, 3600000).unref()
  // Anonymous install counting: only when the owner chose it; checked again at each tick. See docs/PRIVACY.md.
  ;(await import('./stats')).startStatsTimer()
  // A demo copy makes its own owner and family, so nobody meets the setup screen.
  const { demoOn } = await import('./demo-mode')
  if (demoOn() && !hasUsers()) await (await import('./demo-seed')).seedDemo()
  // Developer sign-in: one line that says whether it is on, so nobody is surprised either way. See lib/dev-login.ts.
  const line = (await import('./dev-login')).devLoginStartupLine()
  if (line) (line.level === 'warn' ? console.warn : console.log)(line.text)
  if (hasUsers()) return
  const code = setupCode()
  const { publicOrigins, publicUrl } = await import('./public-url')
  const base = publicUrl()
  if (process.env.RAILWAY_PROJECT_ID && !publicOrigins().length) console.log('This service has no public address yet. In Railway: Settings → Networking → Generate Domain, then redeploy.')
  console.log(`\nFolkbranch is empty. Claim it here:\n  ${base}/setup${code ? `?code=${code}` : ''}\n`)
}
