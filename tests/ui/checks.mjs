// The browser checks, and how one is run: the list `scripts/ui-check.mjs` and `pnpm verify` both use.
// Each entry: its file, the port it prefers (another free one is taken when that is busy: scripts/stand-lib.mjs), the family it
// needs, and whether it only runs with --perf. `name` is what --ui and scripts/verify-map.json use: the file's base name, with
// `@variant` when one file runs more than once.
import { createServer } from 'node:http'
import { createWriteStream, mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startApp } from './serve.mjs'
import { startModelStub } from './model-stub.mjs'
import { releasePort, spawnGroup, staleBuildCheck, takePort } from '../../scripts/stand-lib.mjs'

const root = fileURLToPath(new URL('../..', import.meta.url))

const LIST = [
  { file: 'tests/ui/kit-gallery.mjs', port: 3871 },
  { file: 'tests/ui/smoke.mjs', port: 3985 },
  { file: 'tests/ui/save-indicator.mjs', port: 3975 },
  { file: 'tests/ui/layout.mjs', port: 3590 },
  { file: 'tests/ui/dev-login.mjs', port: 3708, devLogin: true },
  { file: 'tests/ui/rail-hint.mjs', port: 3699 },
  { file: 'tests/ui/open-state.mjs', port: 3589 },
  { file: 'tests/ui/dialog-controls.mjs', port: 3724 },
  { file: 'tests/ui/assistant-entry.mjs', port: 3725 },
  { file: 'tests/ui/assistant-toggle.mjs', port: 3987 },
  { file: 'tests/ui/toast.mjs', port: 3752 },
  { file: 'tests/ui/toast-placement.mjs', port: 3753 },
  { file: 'tests/ui/loader.mjs', port: 3690 },
  { file: 'tests/ui/loader-local-proof.mjs', port: 3759 },
  { file: 'tests/ui/loader-smooth.mjs', port: 3741 },
  { file: 'tests/ui/loader-smooth.mjs', port: 3742, people: 1500, variant: '1500' },
  { file: 'tests/ui/map-layers.mjs', port: 3591 },
  { file: 'tests/ui/languages.mjs', port: 3696 },
  { file: 'tests/ui/chart-drag.mjs', port: 3694, demo: false },
  { file: 'tests/ui/chart-marks.mjs', port: 3695, demo: false },
  { file: 'tests/ui/settings-ai.mjs', port: 3594, stubOnly: true, stubPort: 3794 },
  { file: 'tests/ui/settings-layout.mjs', port: 3596 },
  { file: 'tests/ui/stats-choice.mjs', port: 3702, variant: '914', env: { FOLKBRANCH_STATS_URL: 'http://127.0.0.1:9/v1/ping', DO_NOT_TRACK: '0', FG_SIZE: 'window-914', FOLKBRANCH_TELEMETRY: 'on' } },
  { file: 'tests/ui/stats-choice.mjs', port: 3703, variant: '390', env: { FOLKBRANCH_STATS_URL: 'http://127.0.0.1:9/v1/ping', DO_NOT_TRACK: '0', FG_SIZE: 'phone-390', FOLKBRANCH_TELEMETRY: 'on' } },
  { file: 'tests/ui/update-notice.mjs', port: 3697, releaseStub: true },
  { file: 'tests/ui/assistant-panel.mjs', port: 3595, stub: true },
  { file: 'tests/ui/assistant-dock.mjs', port: 3756, stub: true },
  { file: 'tests/ui/assistant-layers.mjs', port: 3757, stub: true },
  { file: 'tests/ui/assistant-chart-edits.mjs', port: 3758, stub: true },
  { file: 'tests/e2e/map.mjs', port: 3592 },
  { file: 'tests/ui/map-chronicle.mjs', port: 3599, chronicle: true },
  { file: 'tests/ui/chronicle-editor.mjs', port: 3599, chronicle: true },
  { file: 'tests/ui/chronicle-playback.mjs', port: 3599, chronicle: true },
  { file: 'tests/ui/chronicle-layers.mjs', port: 3599, chronicle: true },
  { file: 'tests/ui/story-ask.mjs', port: 3597 },
  { file: 'tests/ui/genogram.mjs', port: 3598 },
  { file: 'tests/ui/own-marker.mjs', port: 3711 },
  { file: 'tests/ui/card-rows.mjs', port: 3790 },
  { file: 'tests/ui/card-tabs.mjs', port: 3707 },
  { file: 'tests/ui/marker-list.mjs', port: 3706 },
  { file: 'tests/ui/marker-hover.mjs', port: 3712 },
  { file: 'tests/ui/person-pages.mjs', port: 3698 },
  { file: 'tests/ui/pages-layout.mjs', port: 3829 },
  { file: 'tests/ui/pages-ux.mjs', port: 3861 },
  { file: 'tests/ui/mention-pages.mjs', port: 3893 },
  { file: 'tests/ui/pages-root.mjs', port: 3951 },
  { file: 'tests/ui/page-icons.mjs', port: 3833 },
  // The save queue of a page is the fallback when shared editing is off (FOLKBRANCH_COLLAB=off, the instant rollback): checked in that mode.
  { file: 'tests/ui/editor-save.mjs', port: 3963, env: { FOLKBRANCH_COLLAB: 'off' } },
  { file: 'tests/ui/editor-save-leaving.mjs', port: 3964, env: { FOLKBRANCH_COLLAB: 'off' } },
  { file: 'tests/ui/sync-collab.mjs', port: 3971 },
  { file: 'tests/ui/update-safety.mjs', port: 3973 },
  { file: 'tests/ui/editor-icons.mjs', port: 3881 },
  { file: 'tests/ui/editor-side-menu.mjs', port: 3883 },
  { file: 'tests/ui/fields-look.mjs', port: 3837 },
  { file: 'tests/ui/width-914.mjs', port: 3700 },
  { file: 'tests/ui/gaps.mjs', port: 3701 },
  { file: 'tests/ui/fit-all.mjs', port: 3746, demo: false, people: 300, variant: '300' },
  { file: 'tests/ui/fit-all.mjs', port: 3749 },
  { file: 'tests/ui/tie-dialogs.mjs', port: 3704 },
  { file: 'tests/ui/names-full.mjs', port: 3733 },
  { file: 'tests/ui/plus-axis.mjs', port: 3734 },
  { file: 'tests/ui/genogram-tab.mjs', port: 3745 },
  { file: 'tests/ui/link-panel.mjs', port: 3751 },
  { file: 'tests/ui/perf-sidebars.mjs', port: 3736, people: 600 },
  { file: 'tests/ui/date-format.mjs', port: 3754 },
  { file: 'tests/ui/family-overview.mjs', port: 3941 },
  { file: 'tests/ui/family-overview.mjs', port: 3942, demo: false, variant: 'empty' },
  { file: 'tests/ui/family-overview.mjs', port: 3943, people: 1000, variant: '1000' },
  { file: 'tests/ui/about-popover.mjs', port: 3877 },
  { file: 'tests/ui/legend-one.mjs', port: 3917, stub: true },
  { file: 'tests/ui/print-legend.mjs', port: 3919 },
  { file: 'tests/ui/print-gallery.mjs', port: 3921 },
  { file: 'tests/ui/print-gallery.mjs', port: 3923, demo: false, people: 300, variant: '300' },
  { file: 'tests/ui/map-reload.mjs', port: 3593, people: 2000, perf: true, chronicle: true },
]

/** Every check, with its name. */
export const CHECKS = LIST.map((c) => ({ ...c, base: path.basename(c.file, '.mjs'), name: path.basename(c.file, '.mjs') + (c.variant ? `@${c.variant}` : '') }))

/**
 * The checks a list of words picks: a word that is a check's name or base name picks that check (all variants of a base);
 * any other word picks every check whose file contains it (the old filter of ui-check.mjs). Empty: every check.
 */
export function pickChecks(words, { perf = false } = {}) {
  const pool = CHECKS.filter((c) => perf || !c.perf)
  if (!words?.length) return pool
  const exact = new Set(words.filter((w) => CHECKS.some((c) => c.name === w || c.base === w)))
  return pool.filter((c) => words.some((w) => (exact.has(w) ? c.name === w || c.base === w : c.file.includes(w))))
}

/**
 * Runs one check: its own app (and model or release stub), then the check's file in a child process with the browser it is
 * told to use. Resolves { ok, ms, code, log } and never throws: a check that could not start is a failure with its reason.
 * `log`: a file the check's output also goes to. `quiet`: not to this terminal.
 */
export async function runCheck(c, { shots, log, quiet = false, env: extraEnv = {} } = {}) {
  const started = Date.now()
  let out = null
  if (log) { mkdirSync(path.dirname(log), { recursive: true }); out = createWriteStream(log) }
  const say = (t) => { out?.write(t); if (!quiet) process.stdout.write(t) }
  let stage = 'starting the app'
  let stub = null, release = null, app = null, stubPort = null
  try {
    // A check that talks to the assistant gets a model that costs nothing: the "local model" provider pointed at a stub.
    // stubOnly: the stub runs, but the app is not told about it (FG_STUB): the check adds it as a provider of its own.
    if (c.stub || c.stubOnly) { stubPort = await takePort(c.stubPort ?? c.port + 100, { shift: true }); stub = await startModelStub(stubPort) }
    if (c.releaseStub) {
      release = createServer((_, res) => {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ tag_name: 'v9999.0.0', html_url: 'https://example.org/releases/v9999.0.0' }))
      })
      await new Promise((resolve) => release.listen(0, '127.0.0.1', resolve))
    }
    const env = { ...c.env, ...(stub && c.stub ? { AGENT_PROVIDER: 'local', AGENT_BASE_URL: stub.url, AGENT_MODEL: 'stub' } : {}) }
    if (release) env.FOLKBRANCH_RELEASES_API = `http://127.0.0.1:${release.address().port}/latest`
    app = await startApp({ port: c.port + Number(process.env.UI_PORT_SHIFT ?? 0), demo: c.demo, people: c.people ?? 0, chronicle: !!c.chronicle, devLogin: !!c.devLogin, env })
    say(`   app ${app.B}\n`)
    // The check must look at the build in .next, not at one a server kept in memory.
    stage = 'checking the running build'
    const fresh = await staleBuildCheck(app.B)
    if (fresh.ok === false) throw new Error(fresh.message)
    stage = 'running the browser test'
    // Asynchronous: the model stub of a check runs in this process and must keep answering.
    const code = await new Promise((done) => {
      // Its own process group: the check and the browser it starts go with this process if it is stopped.
      const child = spawnGroup(process.execPath, [c.file], {
        cwd: root, stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, ...extraEnv, FG_URL: app.B, ...(c.env?.FG_SIZE ? { FG_SIZE: c.env.FG_SIZE } : {}), FG_COOKIE: app.cookie, UI_SHOTS: shots, ...(c.stubOnly && stub ? { FG_STUB: stub.url } : {}),
          NODE_OPTIONS: `--import "${path.join(root, 'tests/e2e/no-tour.mjs')}" --import "${path.join(root, 'tests/ui/browser-guard.mjs')}"` },
      })
      child.stdout.on('data', (d) => say(String(d)))
      child.stderr.on('data', (d) => say(String(d)))
      child.on('exit', (code, sig) => done(sig ? 128 : code))
    })
    return { ok: code === 0, code, ms: Date.now() - started, log }
  } catch (e) {
    say('FAIL while ' + stage + '\n')
    if (!quiet) console.error(e.message)
    return { ok: false, code: -1, ms: Date.now() - started, log, error: e.message }
  } finally {
    await app?.stop()
    stub?.stop(); release?.close()
    if (stubPort) releasePort(stubPort)
    await new Promise((r) => (out ? out.end(r) : r()))
  }
}
