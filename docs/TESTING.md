# Testing

What checks Folkbranch, what each layer catches, how long it takes, and which command to run when. The aim: nothing breaks when a
release reaches people's real archives.

Three sets, one command each:

| Set | Command | When | Time (M-series Mac) |
|---|---|---|---|
| Fast | `pnpm test` | after every change | about 20 s on a quiet machine, 35 s on a busy one |
| One area, slow files included | `pnpm test:area map` (or `access`, `chart`, `data`, `pages`, `print`, `sync`, …) | when you change that area | seconds to a minute |
| Full, before a release | `pnpm verify --jobs 4` | before a release, and before a pull request with `--since develop` | about 45 min with `--jobs 4`, two hours one check at a time |

A bare `vitest run` runs every test file. The split is in `vitest.config.mts`:

- **fast**: every file not named below;
- **slow**: files that take seconds by themselves (the list, with the reason for each, is `SLOW`): generated families, the demo family with its pictures, password-sealed copies, real processes, the access matrix. `pnpm test:all` is fast and slow together;
- **site**: the public site's files (`tests/landing*`, `tests/site-version.test.ts`), generated again at release time: `pnpm test:site`.
- **the walk of several tabs** is not a project of its own: a fixed set of seeds runs in the fast tests (`tests/sync-tabs.test.ts`), and `pnpm test:tabs [walks] [seed]` goes on from a new one, for a night or before a release. It prints the steps and the seed of a walk that broke; that seed is then added to the list in the test.

## Which command when

| When | Command |
|---|---|
| While you work | `pnpm test`, or `pnpm test:area <area>` |
| Types, rules, translations | `pnpm lint && pnpm i18n:check` |
| Before a quick commit | `pnpm verify --quick` (types, translations, ESLint, the fast set) |
| You changed a screen | `pnpm verify --since develop` (the tests and browser checks your changes touch) |
| One browser check | `pnpm verify --only ui --ui layout,toast` |
| Before a release | `pnpm verify --jobs 4`, then `pnpm rehearse --fixture all`, `pnpm test:browser-demo`, `pnpm check:full` where Docker is |
| Before a release reaches real archives | `pnpm build && pnpm rehearse /path/to/a/backup/copy` |
| Right after a deploy | `pnpm smoke https://your.address` |
| To look at the app yourself | `pnpm review:restart` (prints the address) |
| A page says "The archive is updating or unreachable" | `pnpm check:stale` |

## Layers

| Layer | Tool | Where | What it catches |
|---|---|---|---|
| Types | TypeScript | `verify` stage `tsc` | Type errors |
| Translations | `scripts/i18n-check.ts` | stage `i18n` | A phrase missing, unused or duplicated in any language, changed placeholders, plural forms |
| Lint | ESLint | stage `eslint` | React, hooks, accessibility, module boundaries; 0 errors allowed (old findings are listed in `eslint-suppressions.json`) |
| Ratchets | `tests/modularity.test.ts`, `tests/ui-inventory.test.ts`, madge | stage `ratchets` | Sizes, imports between areas and UI-kit numbers may only go down; no import cycle |
| Unit, integration, migrations | Vitest, `tests/*.test.ts(x)` | stage `unit` | Operations, the API, privacy, the agent tools, sync; every released version's archive opened by this code |
| Public site | Vitest, project `site` | stage `site` | The site was not generated again for this version |
| Build | `next build` | stage `build` | What only the bundler finds. Skipped when `.next` is newer than every source (`--build` forces it) |
| Browser checks | Playwright's Chromium, `tests/ui/*.mjs` | stage `ui` | Layout at phone and laptop sizes, every panel, the editor, sync, update safety, print; each on a fresh copy of the app and an invented family |
| Release rehearsal | `scripts/rehearse-release.mjs` | `pnpm rehearse` | This version on archives made by every released one: migrations, pages by hash, backup and restore, shared editing, export and import, the server |
| Deployed smoke | `scripts/smoke-deployed.mjs` | `pnpm smoke <url>` | A deploy that answers wrongly |
| Speed budgets | `tests/ui/map-reload.mjs`, `tests/ui/zoom-thousands.mjs`, `tests/budgets.json` | `pnpm check:perf` | Map reload with 2,000 people and deep chart zoom with 5,000. The map also runs weekly in CI |
| Whole installs | `tests/e2e`, `tests/stability` (Docker) | `pnpm check:full` | Install, upgrade, crash and restore in throwaway containers. Scripts run by hand are listed in `tests/e2e/README.md` |

## pnpm verify

```bash
pnpm verify                      # tsc → i18n → eslint → ratchets → unit → site → build → ui, stops at the first failure
pnpm verify --quick              # tsc, i18n, eslint, the fast set
pnpm verify --jobs 4             # four browser checks at a time
pnpm verify --ui layout,toast    # the browser stage runs only these (a name from tests/ui/checks.mjs, or part of a file name)
pnpm verify --since develop      # tests related to the changed files; browser checks from scripts/verify-map.json
pnpm verify --keep-going         # every stage even after a failure
pnpm verify --only ui --shard 2/3   # one stage; every third browser check from the second (a CI matrix)
pnpm verify --skip build         # leave a stage out
pnpm verify --verbose            # stream each stage's output instead of only writing it to .local/verify/<stage>.log
```

- **The summary.** Every stage with its result and time, then every browser check, slowest first. The logs are in
  `.local/verify/` (one per stage, one per browser check in `.local/verify/ui/`), the screenshots in `ui-shots/`, the whole run
  in `.local/verify/summary.json`. In GitHub Actions the table also goes to the job's summary page.
- **Side by side.** With `--jobs` the checks that measure frames or milliseconds (`TIMED` in `tests/ui/checks.mjs`) still run
  one at a time, after the others.
- **Flaky or broken.** A browser check that fails is run once more, alone, on a fresh copy of the app. Passing then, it is
  reported as `FLAKY` (look at its first log, named in the summary), and the run does not fail. Failing twice, it fails the run.
- **Never Google Chrome.** `pnpm verify` always uses Playwright's own Chromium (`FG_CHANNEL=bundled`; `tests/ui/browser-guard.mjs`
  makes every check's `chromium.launch()` use it). Install it once: `pnpm exec playwright-core install chromium`.
- **Ports.** Each browser check prefers its own port (`tests/ui/checks.mjs`); a port in use, or reserved by another run on this
  computer, is skipped for the next free one (`scripts/stand-lib.mjs`, reservations in the system temp folder).
- **One at a time.** `.local/locks/next.lock` keeps a second `pnpm verify`, a rehearsal or a `review:restart` build in the same folder
  from replacing the `.next` the first one is testing. The message names the process that holds it.
- **The `--since` map.** `scripts/verify-map.json` maps paths (globs) to browser checks. A changed check file runs itself, a file under
  `all` (the kit, global CSS, the test harness, `package.json`) runs every check, a component no rule names runs the `fallback` checks,
  and documentation runs none. Add a rule when you add a check; `tests/stand-lib.test.ts` fails when the map names a check that does
  not exist.

## Servers left behind, and the stale-build guard

Every server the stand starts (`startApp` in `tests/ui/serve.mjs`, `pnpm dev:local`, the rehearsal) runs in a process group of its
own and is recorded in `.local/run/<name>.json` with the process that started it. It stops with that process on exit, Ctrl+C or
SIGTERM, browser included. If the process is killed outright (`kill -9`, a closed terminal), the next `startApp`, `dev:local`,
`review:restart` or `verify` finds the record, sees that its starter is gone, and stops the server.

A server left running across `pnpm build` keeps the old build in memory while its files are gone from disk: open pages then fail
with "The archive is updating or unreachable". `pnpm check:stale` (or `--port 3811`, or an address) compares the build a server
answers on `/api/version` with the one in `.next` and says which to restart. `review:restart` and every browser check run the same
guard; `verify` warns about a stale review copy in the summary.

## The review copy

```bash
pnpm review:restart                       # port 3811, a Russian test archive
pnpm review:restart --port 3921 --lang en
pnpm review:restart --build               # build even when .next looks current
pnpm review:restart --stop                # only stop it
```

It stops the previous copy (by its record, then whatever Folkbranch server still listens on the port; anything else on the port is
named and left alone), builds when a source is newer than `.next`, starts `pnpm dev:local --prod` in the background (log:
`.local/run/review-<port>.log`), waits for `/api/health`, and checks what a person would: `/` sends to `/dev-login`, developer
sign-in works, the chart page is the app shell and its scripts load, the family loads, and `/api/version` names the build in `.next`.
Then it prints only the address. After a restart, a tab that was open may need a hard reload (Cmd+Shift+R).

## The release rehearsal

Run it on a **copy** of a real archive before a release reaches it. It refuses a folder that any process has open, and it never
writes to the folder it is given: it copies it to a temp folder first (a clone on APFS, so photos cost no space).

```bash
# 1. A copy of the real data folder, while the app is stopped (or from the last automatic backup):
docker compose stop folkbranch && cp -a ./data ~/folkbranch-copy && docker compose start folkbranch
#    (an install without Docker: folkbranch stop; cp -a ~/.folkbranch/data ~/folkbranch-copy; folkbranch start)
# 2. The new version's build, then the rehearsal:
pnpm build
pnpm rehearse ~/folkbranch-copy
```

It prints PASS or FAIL with every anomaly, and writes `.local/rehearsals/<time>-<name>/report.txt` and `report.json`:

1. counts before: people, parent links, unions, pages, stories, photos, markers, relationship lines, history, accounts;
2. the startup migrations exactly as the app runs them (`openAt` in `lib/db`): which schema and data migrations ran, their time and
   summaries, and the copies they made;
3. counts after (identical), every page's text, title, owner and stamp identical by hash, each icon a valid `lucide:<name>`, and
   parent and position changed only for former top-level pages moved under their person's one root;
4. the backup the migration made is the archive as it was;
5. that backup restored through the app's own restore-at-start and migrated again gives the same archive;
6. shared editing started on the 10 biggest pages (`--biggest N`): JSON → Y.Doc → JSON identical, the stored state reads back the
   same, the page itself is not written; time and memory;
7. export → import: the archive copy from Settings restored into an empty folder opens to the same archive (and a note when the
   restore keeps shared-editing states with their epochs);
8. the server on the migrated copy: health, version (the build in `.next`), the sign-in page and its scripts, the API with a token
   written into the copy for this run (an editor whose edits wait for review; nothing is written). A real archive gets no session.
   A fixture (no accounts) gets an owner through first-run setup and the test mark, then developer sign-in, the live channel's
   first event, and the chart in Playwright's Chromium (screenshot in the report folder).

`pnpm rehearse --fixture all` runs every released version's archive (`tests/fixtures/archives`, v1.0.0 to v1.9.0, small and large);
CI does on every pull request, and the release workflow before it publishes anything. `--no-browser`, `--no-server` and `--keep`
(keep the temp folder) are there when you need them.

## After a deploy

```bash
pnpm smoke https://demo.folkbranch.com
SMOKE_COOKIE='<a session cookie from your own browser>' pnpm smoke https://your.archive   # also follows the live channel and checks it is not compressed or buffered
```

No credentials and no writes: `/api/health`, `/api/version` (a build, the protocol, not cached), the security headers (CSP, framing,
nosniff, referrer, robots, HSTS on HTTPS), `/` reaching a sign-in page that loads, every script and style of that page answering 200
with long caching, `/api/events` answering at once through the proxy (401 without a session; not held or buffered), and, when the
last smoke run on that address saw another build, whether that build's scripts still load (open tabs keep working until they
reload). With `SMOKE_COOKIE` it also checks that the live channel's first event arrives within 5 s, which a buffering proxy breaks.

## CI

| Job | What |
|---|---|
| `test` | `pnpm lint`, then `pnpm verify --only i18n,ratchets,unit` (fast and slow sets), the audit |
| `ui` | `pnpm build`, three browser checks (`smoke`, `layout`, `save-indicator`); the full browser suite runs on the release Mac |
| `rehearsal` | the migration suites on their own, so a failure there is named as one, then `pnpm rehearse --fixture all` |
| `local-install`, `server-install`, `docker` | install without Docker, the update from the last release, concurrent writers, the image |
| `site` (its own workflow) | `pnpm test:site`, when the site or its generators change |

CI runs on every pull request whatever its base, and on every push to `main`, `develop` and `release/**`. The release workflow
rehearses on every fixture before it builds the image.

## What each browser check guards

| Check | Screens and sizes | What it asserts | Mistakes it guards against |
|---|---|---|
| `tests/ui/layout.mjs` | Tree, map, map-layers panel at 375x812, 390x844, 768x1024 and 1440x900 | Nothing is wider than the screen. Bars and panels are inside the screen and do not overlap. Every bar button has an accessible name. On a phone: icons only, no text labels, buttons at least 40 px (review target: 44 px), bottom bar at most 60 px high | Horizontal scrolling on a phone; a panel covering another control; icon buttons a screen reader cannot name; text labels that do not fit a phone; small touch targets; a bottom bar that takes too much height |
| `tests/ui/map-layers.mjs` | The map's layers panel | People, Events, Routes and "All past moves" switches work. Each kind box works (Births, Marriages and unions, Moves and places of residence, Work, service, study, Deaths, Other). Reset works. A dot shows on the button when a filter is set. The choice survives a reload. The last kind cannot be unchecked. Spanish and Catalan show no Russian or English leftovers | Filters that do not apply; a choice lost on reload; an empty map caused by unchecking everything; untranslated words in Spanish and Catalan |
| `tests/ui/chart-drag.mjs` | The chart, 1440x900 | Dropping a couple's dot on a child who has one of them adds the other parent and says so; a child with a parent outside the couple is refused with a reason and nothing is linked. A selected link shows a handle on each end; dragging one onto another person moves that end, and Undo puts it back | A drag that does nothing on a child with one parent; a refusal with no message; a third parent added |
| `tests/ui/legend-one.mjs` | The one legend at 1440, 914 and 390, with the card and the docked chat | Two tabs, one panel, remembered tab, Escape, nothing overlaps |
| `tests/ui/print-legend.mjs` | The print dialog's preview at 1440, 914 and 390 | The key in each placement, paper, orientation and size; picture dpi and background; remembered choices |
| `tests/ui/chart-marks.mjs` | The chart and its legend, in English, Spanish and Catalan | Adopted, foster and step links are drawn with different dashes; a divorce has two slashes, a separation one, a widowhood none; unmarried partners have a dashed line; the legend names each mark in every language | Kinds of link that look alike; a mark missing from the legend; untranslated legend rows |
| `tests/ui/story-ask.mjs` | A person's Stories tab at 375x812 and 1440x900 | The card offers a link for a relative; the person is already filled in; a link comes out with Copy; the card lists the waiting link; a recording sent through it waits for review with the teller's name and is accepted in place; no list without a session | A flow that asks for the person again; a link that cannot be copied; a recording that comes back and is not seen on the card |
| `tests/ui/genogram.mjs` | The chart, a card, the picker and Settings → Genogram at 390x844 and 1440x900; a reader | Markers show on the chart; the legend lists what the chart holds; a category or all markers turned off leave the cards and the legend, and the choice survives a reload; a card's chip opens its details; the picker adds two at once and offers no identity markers until the owner turns them on; Manage markers opens settings, where an own marker is made, sensitive by default. A relationship added on a card is listed with the other person and its direction, and deleting it removes it from the archive. On a phone the legend waits folded inside the screen and the picker fits. A reader is never sent a sensitive marker or own kind, and the legend never names one | A sensitive marker reaching a reader; a legend naming what the chart does not show; a layer choice lost on reload; a picker or legend wider than a phone |
| `tests/ui/open-state.mjs` | The Chart layers menu, the History panel and the Settings dialog at 1440x900 | Each button is not marked open while closed, says it is open (`aria-expanded` or `data-state`) and looks different while open, and goes back to its resting look when closed. No script errors | A button that gives no sign that its panel is open; a look that stays after the panel closes; a trigger a screen reader cannot tell is open |
| `tests/ui/access-questions.mjs` | Users and access, and a living person's card, at 390x844 and 1440x900 | Another role, making an owner and marking a hidden living person as deceased ask first and say what changes; Cancel changes nothing; a card kept for editors asks nothing; a new key lasts three months | A role changed by one slip; a living relative shown to readers without a word |
| `tests/ui/settings-layout.mjs` | Settings at 320x640, 390x844, 640x900 and 768x1024, in Russian and English | The dialog follows its own width: a list you step into on a phone, a rail of icons at 640, icons with names at 768. No section scrolls sideways. The usage tiles wrap instead of squeezing, and no title or word is cut in the middle. The assistant's picker is never empty, and it names the model in use even when the list lacks it | A phone dialog with two cramped columns; a section wider than the dialog; broken words in the usage tiles; an empty assistant picker |
| `tests/ui/person-pages.mjs` | A person's Biography tab at 1440x900 and 390x844 | Folded, the page tree waits in a switcher with a **+** button and long titles end in an ellipsis. Escape cancels a rename without closing the switcher. Headings give a contents list, in a popover when folded and beside the page when expanded. The sidebar is as wide as it is dragged. A page dragged into another, or moved with Alt+Shift and the arrows, changes its parent. A copy brings the pages inside it, as one history entry. The index lists every page. On a phone nothing scrolls sideways and a long press lifts a page | A page tree that pushes the page down; a drag that does not change the parent; a copy that loses the pages inside; a row menu that needs hover on a touch screen |
| `tests/ui/page-icons.mjs` | A person whose pages were made the old way, with an emoji as the icon, at 914x900 | The tree, the open page and its path draw Lucide icons and no emoji text. The picker offers 150 to 250 icons, finds one by an English or Russian word and saves the new `lucide:name` form | An emoji drawn in the card; a picker that offers emoji; an old page that shows a blank icon |
| `tests/ui/perf-sidebars.mjs` | The chart on 600 people with a stand's genogram data (markers on many people, 40 on one, 30 relationship lines), 914x992 on a processor 4x slower | A person's card shows its frame within 150 ms of the click and nothing blocks the page for over 120 ms while it opens; the Family and Genogram tabs, History and Settings answer within 150 ms; the card still has its content, the chart marks the person and the address names them once things settle | The card, its tabs or a side panel lagging again: the whole chart drawn again for a click, a tab's content built before its frame, a read of the page's layout as a panel is attached, a long list drawn at once |
| `tests/e2e/map.mjs` | The original map scenario | Year slider, play, stacks and place cards, a person's route, line of descent. A reader sees no living relatives. The page asks nothing of another server | Living people shown to readers; broken map controls; a page calling out to another server |
| `tests/ui/map-reload.mjs` (`pnpm check:perf`) | Map on 2,000 invented people and 300 towns | Faces shown within 3 s on a laptop and 7 s on a phone (4x slower processor). First zoom answers within 1.5 s and 3.5 s. Long tasks at most 2 s and 6 s | A map that is slow in the first seconds after a reload; work done for every person that could be done once |
| `tests/ui/zoom-thousands.mjs` (`pnpm check:perf`) | Pinch out to the overview of 5,000 people, zoom in, reverse direction and finish close up | Over 1,500 people stay available on reversal. At rest the cache shrinks to 1,000 cards or fewer and Enter opens the focused person | Cards evicted mid-gesture or retained indefinitely |

At the time of writing, the speed numbers are a fifth to a half of the budgets.

## Adding a UI check

1. Create a file in `tests/ui/`. Its base name is the check's name for `pnpm verify --ui`.
2. Import the helpers from `./lib.mjs`:
   - `ok` records a passing assertion.
   - `open` opens a signed-in browser at a size. The phone size uses touch input and 3x density.
   - `openMap` opens the map.
   - `shot` saves a screenshot of the current state.
   - `finish` ends the check.
   - `SIZES` lists the standard sizes.
3. Assert geometry and behaviour: sizes, overlap, what is inside the screen, what a click does, what survives a reload. Do not compare pixels.
4. Save a `shot` for each state you want a person to look at.
5. Add it to the list in `tests/ui/checks.mjs` (its preferred port, the family it needs), and to the rules in `scripts/verify-map.json` for the files it guards.
6. Run `pnpm verify --only ui --ui <name>` (after `pnpm build`; `node scripts/ui-check.mjs <name>` runs it without the retry and summary).

`tests/ui/serve.mjs` starts the built app on a throwaway data folder, on the port asked for or the next free one (use the address it returns). It takes `SETUP_TOKEN`, loads the demo family, and accepts an optional `people` count for a bigger family.

## Reading a CI failure

1. Open the pull request's checks and find the failed job. A failure in the browser checks is in job `ui`; one in types, lint, ratchets, unit tests or the audit is in job `test`; one in a migration or the rehearsal is in job `rehearsal`. The job's summary page has the table of stages and checks.
2. In the `ui` job, find which check failed (`FAIL` in the summary; `FLAKY` ones passed alone and do not fail the job, but look at them). The names are the files in `tests/ui/` (and `tests/e2e/map.mjs`), with `@variant` when one file runs more than once.
3. Download the `ui-screenshots` and `verify-logs-ui` artifacts from the run (each check's own log is in `ui/<name>.log`). GitHub keeps them for 14 days.
4. Open the screenshot of the failing state at phone and laptop size.
5. Reproduce on your computer: `pnpm verify --only ui --ui <check name>` (after `pnpm build`).
6. If the screenshot shows a real problem, fix the code. If the check itself is wrong, change the check and say why in the pull request.

## A bug fix comes with a test that fails without the fix

Every bug fix needs a test that fails on the old code and passes on the new code.

- Put a unit test in `tests/`. Put a browser check in `tests/ui/`.
- In the pull request, say how you checked that the test fails without the fix. For example: revert the fix on your computer, run the test, see it fail for the reason the bug describes, then restore the fix.

The same rule applies to a changed check. A test that passes with the bug present does not guard anything.

## Why screenshots are kept but pixel comparison is not used

- Screenshots are saved for every state and kept in CI for 14 days, so a person can look at the page.
- Pixel comparison is not used. Small rendering differences between machines make a pixel check fail for reasons that are not bugs. It is noisy.
- Instead, the checks assert geometry (sizes, overlap, inside the screen) and behaviour (clicks, state, reload). These fail for the mistakes that matter and not for rendering noise.

## Measuring how fast the side panels open

The check above only fails on a return of the old lag. To see the numbers, build once and run the profiling harness; it starts its own copy of the app on a throwaway data folder and touches nothing else:

```bash
pnpm build
node scripts/perf-sidebars.mjs                      # 600 people, 914 and 390 px wide, 4x and 6x slower processor, 10 runs each
node scripts/perf-sidebars.mjs --runs 5 --throttle 4 --size 914 --only card-open,genogram,settings
node scripts/perf-sidebars.mjs --out ./perf-out     # also writes perf-sidebars.json with every run
```

For each panel (the card, each of its tabs, History, Review, the assistant, Settings) it prints the median of the runs: `first`, the click to the first frame with the panel in it; `anim`, the click to the end of its animation (the first frame when it has none); `settle`, the click to the last change in the page; `long`, the longest task during the open; `tbt`, the time those tasks held the page beyond 50 ms; `drop`, frames the page missed while opening; `commits`, how many times React drew.

To find out *why* a panel is slow, take a trace of one opening:

```bash
node scripts/perf-trace.mjs --what card --rate 4 --size 914 --out ./perf-out   # card | genogram | history | review | assistant | settings
```

It writes `trace-*.json` (open it in the Performance panel of Chrome) and a CPU profile (`*.cpuprofile`), and prints where the main thread's time went. For the time each component took, build with `pnpm exec next build --profile --no-mangling` and run it with `PERF_REACT=1`; the output then lists every React commit with its heaviest components.
