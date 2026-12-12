#!/usr/bin/env node
// A trace of one sidebar opening, for finding what costs time: node scripts/perf-trace.mjs [--what card|genogram|history|settings|assistant|review] [--rate 4] [--size 914] [--people 600] [--out DIR] [--css 'extra css to try']
// Writes trace.json (open it in the Performance panel of Chrome) and cpu.json (a CPU profile), and prints where the main
// thread's time went between the click and the next quiet moment: by kind of work, and the heaviest scripts and functions.
import { writeFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { startApp } from '../tests/ui/serve.mjs'
import { launch, openPage, throttle, measure, seedStand, sleep } from '../tests/ui/perf-lib.mjs'

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1] }
const WHAT = arg('what', 'card'), RATE = +arg('rate', 4), W = +arg('size', 914), PEOPLE = +arg('people', 600), OUT = arg('out', '.'), PORT = +arg('port', 3732)
mkdirSync(OUT, { recursive: true })
const app = await startApp({ port: PORT, people: PEOPLE })
try {
  const br = await launch()
  const { page, cdp, ctx } = await openPage(br, app.B, app.cookie, { width: W, height: W <= 640 ? 844 : 992 })
  await page.goto(app.B + '/'); await page.locator('.pcard').first().waitFor({ timeout: 90000 })
  const bigId = await page.locator('.pcard[data-person]').first().getAttribute('data-person')
  await seedStand(app.B, app.cookie, bigId)
  await page.reload(); await page.locator('.pcard').first().waitFor({ timeout: 90000 }); await sleep(2000)
  if (arg('css', '')) await page.addStyleTag({ content: arg('css', '') })
  const card = `.pcard[data-person="${bigId}"] .card-main`
  const targets = {
    card: [() => page.locator(card).evaluate((el) => el.click()), 'aside.panel'],
    genogram: [() => page.locator('[role=tab][id$="-trigger-genogram"]').click(), '[role=tabpanel][id$="-content-genogram"]'],
    history: [() => page.locator('button[aria-label="History"]').click(), 'aside.side-sheet'],
    review: [() => page.locator('button[aria-label="Review"]').click(), 'aside.side-sheet'],
    assistant: [() => page.locator('button[aria-label="AI assistant"]').click(), 'aside.assistant:not([hidden])'],
    settings: [() => page.locator('button[aria-label^="Settings"]').click(), '[role=dialog]'],
  }
  if (WHAT === 'genogram') { await page.locator(card).evaluate((el) => el.click()); await page.locator('aside.panel').waitFor(); await sleep(1500); await page.locator('[role=tab]').nth(1).click(); await sleep(800) }
  await throttle(cdp, RATE)
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 })
  await cdp.send('Tracing.start', { transferMode: 'ReturnAsStream', categories: 'disabled-by-default-devtools.timeline.invalidationTracking,devtools.timeline,disabled-by-default-devtools.timeline,disabled-by-default-devtools.timeline.frame,v8.execute,blink.user_timing,cc,viz' }).catch(() => {})
  await cdp.send('Profiler.start')
  const res = await measure(page, ...targets[WHAT])
  const { profile } = await cdp.send('Profiler.stop')
  const done = new Promise((r) => cdp.once('Tracing.tracingComplete', r))
  await cdp.send('Tracing.end')
  const { stream } = await done
  let trace = ''
  for (;;) { const c = await cdp.send('IO.read', { handle: stream }); trace += c.data; if (c.eof) break }
  writeFileSync(path.join(OUT, `trace-${WHAT}-x${RATE}-${W}.json`), trace)
  writeFileSync(path.join(OUT, `cpu-${WHAT}-x${RATE}-${W}.cpuprofile`), JSON.stringify(profile))
  console.log(JSON.stringify({ ...res, react: undefined }))
  for (const r of res.react ?? []) console.log(`commit @${r.at} ${r.total?.toFixed?.(1)}ms: ${(r.top ?? [r.err]).join(' | ')}`)
  // Self time per function from the CPU profile, then per script.
  const nodes = new Map(profile.nodes.map((n) => [n.id, n]))
  const self = new Map(), perFile = new Map()
  const dt = profile.timeDeltas
  profile.samples.forEach((id, i) => { const n = nodes.get(id); const key = `${n.callFrame.functionName || '(anon)'} ${(n.callFrame.url || '').split('/').slice(-1)[0]}:${n.callFrame.lineNumber}:${n.callFrame.columnNumber}`; const d = (dt[i] ?? 0) / 1000; self.set(key, (self.get(key) ?? 0) + d); const f = (n.callFrame.url || n.callFrame.functionName || '?').split('/').slice(-1)[0]; perFile.set(f, (perFile.get(f) ?? 0) + d) })
  const top = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${v.toFixed(1).padStart(8)} ms  ${k}`).join('\n')
  console.log('\nBy script (self ms, throttled):\n' + top(perFile, 12) + '\n\nBy function:\n' + top(self, 30))
  // Main-thread time by trace event kind.
  const ev = JSON.parse(trace); const events = Array.isArray(ev) ? ev : ev.traceEvents
  const kinds = new Map()
  for (const e of events) if (e.ph === 'X' && e.dur && ['UpdateLayoutTree', 'Layout', 'PrePaint', 'Paint', 'Layerize', 'Commit', 'FunctionCall', 'EvaluateScript', 'RunMicrotasks', 'FireAnimationFrame', 'HitTest', 'ParseHTML', 'UpdateLayer', 'CompositeLayers', 'MajorGC', 'MinorGC', 'V8.GC_SCAVENGER', 'ProfileCall', 'TimerFire', 'EventDispatch', 'v8.callFunction'].includes(e.name)) kinds.set(e.name, (kinds.get(e.name) ?? 0) + e.dur / 1000)
  console.log('\nTrace, by kind (ms, all threads, nested events overlap):\n' + top(kinds, 20))
  await ctx.close(); await br.close()
} finally { app.stop() }
