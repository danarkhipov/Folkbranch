# Modularity: how much logic is reused, and where own code meets libraries

An audit of `app/`, `components/` and `lib/` (9 Dec 2026, on `feat/genogram-markers` after the sync engine, update safety and the AI switch were merged). The numbers come from `pnpm audit:modules` (`scripts/audit-modules.mjs`), which runs offline: the TypeScript compiler API reads the imports and the `jscpd` devDependency (a self-contained Rust binary, MIT) finds copied code. The module map that new code follows is [MODULES.md](MODULES.md); the ratchet is `tests/modularity.test.ts` with its baseline `docs/modularity-baseline.json`.

## Baseline

| Measure | Value | Ratcheted |
|---|---|---|
| Files / lines (`.ts`, `.tsx`) | 474 / 60,695 | |
| Copied lines (jscpd: 3+ lines and 40+ tokens, exact clones) | **1.11 %** (673 lines in 117 clones) | yes, may only go down |
| Import cycles (groups of files importing each other at run time; type-only imports do not count) | **2** (3 before the first steps below) | yes |
| Files over 600 lines | **6** | yes |
| "God files" (400+ lines and 15+ exports, 25+ imports or 25+ importers) | 12 | reported |
| Layering violations (lib → components/app, kit → feature component, components → app, UI → database) | **1** | yes |
| Server-only modules (database, `node:*`, `sharp`, `yauzl`…) reached from a `'use client'` file | **0** | yes |
| `lib/` files that import React (hooks living in `lib/`) | 16 | reported |
| Imports that cross a domain boundary | 1,380 | reported |

**Reading it.** Textual duplication is low: the code is written densely and copied blocks are rare. The reuse problem is semantic: the same small job written by hand in many places (storage, query keys, `fetch` error handling, Escape/outside-press, clamp), listed under [Shared logic written several times](#shared-logic-written-several-times). `pnpm check` runs `madge --circular` and currently fails on the two cycles that remain.

### Import cycles

1. `lib/sync/doc-provider.ts > lib/sync/index.ts > lib/sync/doc-provider.ts`: `index.ts` loads `doc-provider` with a dynamic `import()` and `doc-provider` imports `clientId`, `reportDoc`, `sync` back. Fix: move those three into `lib/sync/session.ts` that both import. Owned by the sync/update-safety work; not touched here.
2. `components/genogram.tsx > components/marker-kind-fields.tsx > components/genogram.tsx`: `marker-kind-fields` takes `MarkerBadge` from `genogram`. Fix: move `MarkerBadge` into `components/marker-badge.tsx` and re-export it from `genogram.tsx`. Both files are in the UI-kit migration now; do it there.
3. ~~`lib/ops/people.ts > lib/ops/genogram.ts`~~ fixed: the marker checks moved to `lib/ops/marker-check.ts` (step 1 below).

### Layering

- The one violation: `components/ui/person-row.tsx` imports the feature component `components/person-mini.tsx`. Fix in the kit: take the avatar as a prop or move `PersonMini`'s portrait into `components/ui`. Recorded in `eslint-suppressions.json`.
- Nothing a `'use client'` file loads reaches the database or a Node-only module (the client closure of 160 client roots was walked).
- 16 `lib/` files import React: the `useSyncExternalStore` stores (`chart-layers`, `map-layers`, `legend-open`, `lib/smart/*`), `client.tsx`, `use-live`, `use-recorder`, `sync/react.ts`, `selection`, `card-tab`, `chart-focus`, `app-box`, `i18n-load`. Allowed, but new hooks go to `lib/hooks/` or next to the component (see MODULES.md).

### The 25 largest clones

| Lines | First | Second | Proposal |
|---|---|---|---|
| 21, 18, 10 | `components/ai-elements/prompt-input.tsx:251-271`, `:411-428`, `:276-285` | same file `:315-335`, `:438-454`, `:340-349` | Vendored AI Elements code: keep in step with upstream, or trim the unused paths |
| 15 | `lib/smart/face-id.ts:101-115` | `lib/smart/face-id.ts:160-174` | One `openPrints(mode)` for the two IndexedDB transactions (or `idb`) |
| 12, 9, 7, 7 | `components/chart-links.ts:133-144`, `:49-57`, `:112-118`, `:131-137` | `chart-links.ts:202-212`, `:68-76`, `:191-197`; `chart-move.ts:18-24`, `:25-31` | One `pointerDrag({ onMove, onDrop })` helper for chart link and card dragging |
| 9 | `components/assistant-panel.tsx:147-155` | `components/assistant-setup.tsx:151-158` | One model/provider picker component |
| 9 | `components/settings/kinship-case.tsx:53-61` | `components/settings/share-links.tsx:38-46` | Kit row with a menu (UI kit) |
| 8 | `app/api/agent/files/route.ts:28-35` | `app/api/tell/[token]/route.ts:24-31` | One upload-reading helper in `lib/api/` |
| 8, 7 | `app/api/archive/route.ts:31-38`, `app/api/agent/files/route.ts:28-34` | `app/api/family-file/route.ts:10-17`, `:26-32` | One `fileResponse(name, body, type)` in `lib/api/` |
| 8 | `lib/demo-family-check.ts:480-487` | `lib/demo-family-check.ts:497-504` | Demo check script: leave |
| 8 | `lib/gedcom.ts:320-327` | `lib/gramps.ts:234-239` | One `importedPerson()` builder for both importers (careful: attack tests) |
| 8 | `lib/kinship-ca.ts:10-17` | `lib/kinship-es.ts:13-20` | Shared Romance-language kinship helper |
| 8, 8 | `components/settings/access.tsx:4-11` | `settings/share-links.tsx:4-11`, `settings/tokens.tsx:4-11` | One import block / one role-label helper |
| 8 | `components/settings/cloud-faces.tsx:91-98` | `components/settings/cloud-speech.tsx:124-131` | One cloud-service settings section |
| 8 | `lib/smart/gigaam-worker.ts:20-27` | `lib/smart/speech-worker.ts:35-42` | One worker message loop |
| 7 | `lib/demo-text-b.ts:277-283` | `lib/demo-text-c.ts:124-130` | Demo text: leave |
| 7 | `components/genogram-ties.tsx:64-70` | `components/link-panel.tsx:38-44` | One `openTieEditor` store |
| 7 | `lib/smart/cloud.ts:25-31` | `lib/smart/face-cloud.ts:31-37` | `storedValue`-style switch from `lib/util/stored.ts` |
| 6 | `app/api/agent/files/route.ts:14-19` | `app/api/agent/route.ts:26-30` | Shared actor/limits preamble |

`jscpd --similarity 0.9` (structurally similar functions) adds: the shadcn wrappers in `components/ui/*` (expected), `row(id)` written four times in `lib/ops/{media,pages,people,stories}.ts`, `revokeShare` / `revokeStoryRequest`, `inLawViaSpouse` / `inLawOfKin` in the Catalan and Spanish kinship files.

### Size hot spots: the 25 largest files

| File | Lines | Split proposal |
|---|---|---|
| `components/map-view.tsx` | 1112 | One 900-line component with 19 effects: extract `useMapUrlState` (`?y=&p=&line=`), `useMapCamera`, `useMapKeys`, the follow chip and the year controls; the Leaflet setup (`smoothTouchZoom`, `insets`) to `map-canvas.ts` |
| `lib/demo-family-check.ts` | 1008 | Demo-only check script: move to `scripts/` or split by check; exempt from product budgets |
| `components/ai-elements/prompt-input.tsx` | 932 | Vendored AI Elements: drop unused exports (attachments, referenced sources) or keep upstream-identical |
| `lib/ops/registry.ts` | 860 | Already partly split (`registry-chart.ts`); split by area (`registry-people`, `-pages`, `-places`, `-genogram`) with one `REGISTRY` merge |
| `components/page-editor.tsx` | 649 | Mark toolbar parts (`MarkEntries`, `MarkItems`, `MarkToolbarButtons`, `BlockMenu`) to `page-editor-marks.tsx`; the save/collab glue to a hook |
| `lib/graph/layout.ts` | 644 | Rows and generations (`arrangeRows`, `generations*`, `branchOrder`) to `graph/rows.ts`; keep `layoutFamily` the entry |
| `lib/ops/tools.ts` | 596 | Tools by area as the registry; the read tools to `tools-read.ts` |
| `components/map-people.ts` | 575 | `PeopleLayer` class: label fitting to `lib/map-layout.ts` (pure, testable), drawing stays |
| `components/family-app.tsx` | 574 | 26 `useState`, 17 effects: `useUrlView`, `useAppShortcuts`, `useFileDrop`, `usePanels` |
| `lib/demo-text-c.ts`, `-b.ts` | 548, 515 | Content, not code: exempt |
| `lib/gedcom.ts` | 548 | Reader and writer apart: `gedcom-read.ts`, `gedcom-write.ts`, dates/coordinates in `gedcom-values.ts` |
| `components/person-details.tsx` | 534 | `FactRow`, `SourceRow`, `Versions`, `LifeLine` each to its own file |
| `lib/demo-art.ts` | 501 | Demo: leave |
| `lib/ops/people.ts` | 490 | `maskedGraph` and the graph cache to `people-read.ts`; writes stay |
| `components/assistant-panel.tsx` | 465 | `ToolCall`, `Steps`, `Plan`, `ChatHistory`, `ModelPick` to `assistant-parts.tsx` |
| `lib/ops/core.ts` | 465 | Imported by 72 files: split `Actor`/roles, `mutate`/`Changes`, `REFERENCES` so a change to one does not touch all |
| `lib/db/schema.ts` | 437 | One file by design (drizzle-kit); keep |
| `components/map-trails.ts` | 430 | Geometry (`drawGhost` and friends) to `lib/map-trails-geometry.ts`, canvas drawing stays |
| `components/person-pages.tsx` | 423 | Layout choice and the page list apart |
| `components/print-dialog.tsx` | 422 | 22 `useState`: one `usePrintOptions` reducer, saved settings through `lib/util/stored.ts` |
| `lib/demo-family.ts` | 415 | Demo data: leave |
| `components/settings/ai-overview.tsx` | 389 | Provider rows and usage table apart |
| `components/genogram-ties.tsx` | 388 | Tie editor dialog and the tie list apart; the `openTieEditor` store shared with `link-panel` |
| `components/graph-parts.tsx` | 386 | 17 exports: `CardMarks`, card, line parts each in a file under `components/chart/` |

### Shared logic written several times

Counted by reading the hits, not by grep alone. "Hand-written" means a separate implementation, not a call of a helper.

| Job | Implementations | Where (examples) | Helper today | Proposed single home |
|---|---|---|---|---|
| localStorage with try/catch | ~28 wrappers, 54 raw calls in 24 files; 6 copies of "cached value + listeners + `useSyncExternalStore`" | `lib/smart/{cloud,face-cloud,models,settings}.ts`, `components/{family-app,panel-size,place-map,retry-screen}.tsx`, `lib/sign-out.ts` | **`lib/util/stored.ts` (new)**: `readStored`, `writeStored`, `removeStored`, `storedValue` | done for chart layers, map layers, legend, chats; the rest migrates as files are touched |
| TanStack Query keys | 154 inline `queryKey` arrays in ~50 files; `['graph']` ×18 in 13 files, `['history']` ×17, `['places']` ×12 | `chart-links.ts`, `chart-selection.ts`, `story-*`, `places-tab.tsx`, `lib/client.tsx` | none | **done**: `lib/query-keys.ts` (`qk.graph`, `qk.pagesOf(id)`…), every inline key |
| `fetch` error to `Error` | 8 copies of `Object.assign(new Error(json.error ?? statusText), …)`; 3 `/api/health` pings; 2 identical auth `post` | `story-dialog`, `tell-screen`, `assistant-panel`, `lib/smart/cloud.ts`, `face-cloud.ts`, `auth-screens`, `sign-in-buttons` | `api()` in `lib/client.tsx` | **done**: `lib/http.ts` (`errorOf`, `errorMessage`, `serverUp`); the auth `post` is one copy and stays |
| Server calls to outside services | 3 verbatim `ask(url, init, timeout)` (fetch + `AbortSignal.timeout` + `OpError 502`) | `lib/faces/service.ts:111`, `lib/transcribe/service.ts:113`, `lib/agent/provider-key.ts:142` | none | **done** for `faces` and `transcribe`: `lib/ops/http.ts` `askService`; `provider-key.ts` reads the status too and stays |
| Retry / backoff | `lib/sync/retry.ts` is the policy; `use-live.ts` has its own jittered backoff | `lib/use-live.ts:70` | `retryDelay` | `use-live` calls `retryDelay` |
| Debounce, sleep, "wait for a node" | ~8 debounces, 6 `await new Promise(r => setTimeout(r))`, 6 DOM poll loops | `person-pickers`, `map-view`, `graph-canvas`, `lib/{chart-svg,chart-image,print-chart}.ts`, `lib/card-tab.ts` | none | `lib/util/timing.ts` (`debounce`, `nextTask`, `pollFor`) |
| Escape / outside press | 13+ Escape handlers, 7 with the same "no dialog open" guard; 5 outside-press | `chronicle-page`, `link-panel`, `person-pickers`, `map-view`, `family-app`, `marker-list`, `graph-canvas` | none | **partly done**: `components/hooks/use-escape.ts` (ten listeners); drag, list and React `onKeyDown` ones stay; `use-outside-press` open |
| Media queries | 6 reduced-motion, 9 `max-width: 640px`/`innerWidth <= 640` | `map-view`, `map-follow`, `marker-list`, `chart-view`, `family-app`, `chart-bars` | `useMedia` hidden in `legend-panel.tsx` | `lib/media.ts`: `reducedMotion()`, `isNarrow()`, `NARROW_PX` |
| Clipboard | 2 full (with `execCommand` fallback), 3 raw | `components/ui/copy.tsx`, `save-status.tsx` (`copyOut`), `assistant-panel`, `text-dialog`, `settings/ai-overview` | `copyOut`, not exported | **done**: `lib/util/clipboard.ts` `copyText()` |
| Download a Blob | 7 copies, revoke after 1 s, 10 s or 30 s | `family-overview`, `print-dialog` ×3, `settings/{share-links,recovery,ai-overview}` | none | **done**: `lib/util/download.ts` `saveBlob()` (the AI settings file now revokes on a zero timer) |
| HTML escaping | 3 (two identical, one without `'`) | `lib/person-sheet.ts`, `lib/ops/family-file.ts`, `lib/chart-svg.ts` | **`lib/util/html.ts` (new)** | done |
| IDs | ~6 hand-written (`Math.random().toString(36)` ×3, `crypto.randomUUID` direct) | `lib/claims.ts:13`, `components/genogram.tsx:59`, `page-editor.tsx:488` | `newId` (server, nanoid 12) | **done**: `lib/util/id.ts` `newId` (nanoid 12); no id shape is validated, only a 40-character cap |
| Sorting names | 7 bypasses of `collator(lang)` (plain `localeCompare` or a bare `Intl.Collator`) | `lib/ops/{gaps,family-file,tools,place-guesses}.ts`, `lib/agent/models.ts`, `chronicle-page` | `collator`, `compareNames` | `collator` is cached and used in `lib/ops/{gaps,place-guesses,tools,family-file}` (numbers in number order, case and accents tie; `tests/collator.test.ts`); client sorts without a `lang` stay |
| Pair keys `[a,b].sort().join('\|')` | 9 one-liners | `lib/{gedcom,textformat,import-formats,genogram-ties}.ts`, `lib/graph/layout.ts` ×3, `merge-people` (stored in a setting) | `pairKey` in `merge-people` | not worth a helper; leave |
| Month tables / numeric date parsing | 4 month tables, 5 `dd.mm.yyyy` parsers | `lib/search/dates.ts`, `lib/ops/date-range.ts`, `dates-format.ts`, `date-checks.ts`, `gedcom.ts` | `dates-format.ts` | merge `search/dates.ts` and `ops/date-range.ts` month tables (agent-visible: test first) |
| Permission checks | ~17 `me.role === 'owner'` in components, ~26 `actor.role` in `lib/ops`/`lib/agent` | `map-view`, `family-app`, settings | `canEdit` in context, `seesOnlyPublic`, `requireRole` | `lib/access.ts` (`isOwner`, `canEdit`): security semantics, its own change with tests |
| clamp | ~80 inline `Math.max(a, Math.min(b, x))` in ~40 files, 3 named locals | `lib/map-scrub.ts`, `lib/graph/ties.ts`, `lib/print-legend.ts`… | none | `lib/util/math.ts` `clamp`; migrate lazily |
| Truncation with `…` | 8 | `chat-store`, `kinship-case`, `map-timeline` (code-point aware), `family-file`, `history-text`, `linkify`, `graph-canvas`, `agent` | none | `lib/util/text.ts` `clip()` based on the code-point-aware one |

## Own code vs libraries

Sizes are minified+gzip from bundlephobia for the latest version (checked 9 Dec 2026); licences from npm. Only MIT, Apache-2.0, BSD and ISC are considered. "Risk" is risk to behaviour, tests and stored data. Effort: S = hours, M = a day or two, L = a week.

| Area | Our code (lines) | Library / platform option | Size, licence, maintenance | Risk | Effort | Benefit | Verdict |
|---|---|---|---|---|---|---|---|
| Genealogical dates (`~1876`, `<1900`, ranges, "1883 or 1886" kept as typed) | `lib/dates-format.ts` 264, `date-segments` 83, `date-checks` 66, `family-dates` 178, `search/dates` 69, `ops/date-range` 32 | `temporal-polyfill` 1.0.9 (19 kB, MIT), date-fns 4.4 (tree-shaken), `Intl.DateTimeFormat` | Temporal native in Chrome 144+/Firefox 139+, not Safari stable | High: partial and free-text dates fit no library; the "a date is three numbers, no time zone" rule is deliberate | L | none | **KEEP**. Merge the two month tables (`search/dates`, `ops/date-range`) |
| Name search (stems, sound folding, Latin↔Cyrillic, keyboard layout, Damerau-Levenshtein, nicknames, highlight ranges) | `lib/search/*` 436, `name-match` 41, `names` 71 | Fuse.js 7.5 (9 kB, Apache-2.0), uFuzzy 1.0 (4 kB, MIT), FlexSearch 0.8 (16 kB), MiniSearch (already in) | all maintained | High: none does Russian stems, tiers or exact mark ranges; tests cover Cyrillic, es/ca and word order | M | negative | **KEEP** (documented choice; MiniSearch stays for the assistant's archive search) |
| Long lists (people picker, places, history, page index) | rendered whole; chart culling `lib/graph/visible.ts` 36 | `@tanstack/react-virtual` 3.14 (11 kB, MIT, React 19) | active | Medium (keyboard, scroll restore) | M | only for archives of thousands; no benchmark in the repo shows a need | **EVALUATE** with `pnpm check:perf` on a 5,000-person fixture; keep `visible.ts` |
| Page tree drag and drop (long press, edge scroll, before/inside/after) | `components/page-tree.tsx` 370 (pure rules `lib/page-tree.ts` 144, tested) | `@atlaskit/pragmatic-drag-and-drop` 4.0 (core <1 kB + tree hitbox package, Apache-2.0), `@dnd-kit/react` 0.5 (32 kB, pre-1.0) | active | Medium | M | ~150 lines of pointer code, accessible keyboard moves | **REPLACE-LATER** with pragmatic-drag-and-drop (its tree-item hitbox matches our zones); keep `lib/page-tree.ts` |
| Chart link and card dragging | `components/chart-links.ts` 243, `chart-move.ts` (4 clones) | none fits a d3-zoom canvas | | | S | | **KEEP**; extract one `pointerDrag` helper (clones above) |
| Popover / tooltip positioning | Radix (in); `ui/hints.tsx` global tooltip, `marker-list.tsx` obstacle routing, `tie-linkbar`, `link-panel` | `@floating-ui/react` (30 kB), Popover API (Baseline 2025), CSS anchor positioning (core Baseline Jan 2026, not complete) | | Medium | M | | **KEEP Radix**; move `tie-linkbar`/`link-panel` placement onto Radix Popover in the UI kit; anchor positioning later (no Safari 26 fallback today) |
| Toasts | `components/ui/toast.tsx` 218 (6 variants, undo, progress, pause on hover, placement above the dock), tested | sonner 2.0 (9 kB, MIT) | active | Low-medium | S | ~150 lines | **KEEP** (no gain big enough; the undo and progress toasts are custom) |
| Forms / validation | zod in 39 server files; components hand-check; email regex in `lib/owner-email.ts:10` and `settings/account.tsx:86` | react-hook-form 7.93 (16.5 kB) + `@hookform/resolvers` | active | Medium | L | forms are small, autosaved field by field | **KEEP** forms; **REPLACE-NOW** candidate: the two email regexes by one zod `z.email()` check (test both accept the same addresses) |
| UI state | 7 contexts, ~45 `useSyncExternalStore`, ~25 localStorage keys | zustand 5.1 (0.5 kB), jotai | | Low | M | | **KEEP**; one helper `lib/util/stored.ts` (done) instead of a store library |
| Data fetching | TanStack Query (in), `api()`, `use-live.ts` SSE; sync outbox (deliberate) | TanStack Query | | Low | S | | **KEEP**; add `lib/query-keys.ts`; `use-live` uses `retryDelay` |
| IndexedDB | `lib/smart/face-id.ts` raw (~20 lines, 1 clone); `lib/sync/store.ts` (deliberate); `y-indexeddb` (in) | idb 8.0 (1.5 kB, ISC) | active | Low | S | ~20 lines, the 15-line clone | **REPLACE-LATER** (`face-id.ts` only) |
| i18n | `lib/i18n.ts` 73 (i18next, `Intl.PluralRules`), `i18n-legacy.ts` 258 (generated table), kinship rules per language | i18next (in), `Intl.ListFormat` (unused) | | | | | **KEEP**. `i18n-legacy.ts` is generated; delete when no archive needs Russian keys |
| GEDCOM | `lib/gedcom.ts` 548, tested with attack inputs | `gedcom` 3.0 (47 kB, ISC, 0.2k stars), `parse-gedcom` (stale 2021), `read-gedcom` (stale 2022) | weak | High (untrusted input, coordinates in five dialects, round-trip tests) | L | negative | **KEEP** |
| Gramps XML | `lib/gramps.ts` 295, regex tokenizer with a test against slow inputs | an XML parser (fast-xml-parser) | | Medium-high | M | | **KEEP** (the tokenizer reads no DTD by design) |
| CSV | `lib/import-formats.ts` `parseCsv` (~30 lines: separators, quotes, BOM) | papaparse 5.7 (6.7 kB, MIT) | active | Low-medium | S | ~25 lines, streaming | **EVALUATE**: worth it only if large CSVs appear; column guessing stays ours |
| ICS | `lib/family-dates.ts:157-178` (yearly all-day events) | ics 3.12 (22 kB), ical-generator 11 (9 kB) | | Low | S | no line folding today | **KEEP**, add 75-octet line folding (RFC 5545) to ours |
| ZIP | `yauzl`/`yazl` (in); `lib/zip-guard.ts` 32 (bomb check before unpacking) | fflate 0.8 (12 kB), zip.js | | High (security) | S | | **KEEP**; note the browser XLSX path (`import-dialog.tsx` + `read-excel-file`) is not behind `zip-guard`: add a size cap there |
| XLSX | `read-excel-file` (in) | exceljs (stale 2023, 250 kB), SheetJS (npm copy stale) | | | | | **KEEP** read-excel-file |
| Images / EXIF | `sharp` (in) with `rotate()`; `react-easy-crop`; no own resizing or EXIF code | browser-image-compression, exifr (stale 2021) | | | | | **KEEP** (nothing hand-written) |
| IP classification for outbound requests | `lib/ai/safe-url.ts` ~50 lines, `lib/ops/media.ts:234` `isPrivateAddress` 12 | `node:net` `BlockList` (platform) | built in | High (SSRF guard) | S | ~45 lines, one rule set | **REPLACE-LATER**: one `BlockList`-based classifier, after testing `::ffff:` mapped and special addresses against both current tests |
| Map | Leaflet (in); own canvases, stacking `lib/map-layout.ts` 137 (hysteresis), Mercator `map-motion.ts` 96 | supercluster 9.1 (4 kB, ISC), MapLibre | | Medium | M | | **KEEP**: stacks are by town with sticky anchors, not clusters |
| Chart layout | `lib/graph/layout.ts` 644, `order.ts` 223, `tracks.ts` 83, on dagre (in) | d3-dag 2.0 (42 kB, MIT), elkjs (EPL/GPL: excluded), d3-hierarchy (trees only) | | High: families are not trees; quality tests on geometry | L | negative | **KEEP** |
| PDF / SVG / PNG | `lib/print-chart.ts` 260 on pdf-lib (in), `chart-svg.ts` 167, `chart-image.ts` 246 | jsPDF + svg2pdf (150 kB), html-to-image | | High (vector output, font subsetting) | L | negative | **KEEP** |
| Colours | 2 hex→rgb one-liners (`print-chart.ts:17`, `map-chronicle.ts:33`) | colord 2.14 (2 kB) | | | S | | **KEEP**; share the one-liner |
| IDs | nanoid (in) + 3 `Math.random().toString(36)` | nanoid, `crypto.randomUUID` | | Low | S | collision safety | **REPLACE-NOW** (`lib/claims.ts`, `components/genogram.tsx` → nanoid; claim ids are stored: check the shape `[a-z0-9]{8}` is not validated anywhere first) |
| Sorting | `collator(lang)` exists; 7 bypasses | `Intl.Collator` (platform) | | Low-medium (order changes) | S | correct order per language | **REPLACE-NOW** as a behaviour fix with tests |
| Diff | `diffLines` in `lib/page-text.ts` 17 lines (LCS, capped) | jsdiff 9.0 (7.7 kB, BSD-3) | | Low | S | none | **KEEP** (17 lines, one use) |
| Hotkeys | `components/undo-keys.ts` 57 (pure, tested), `family-app.tsx` shortcuts | tinykeys 4.0 (1 kB), react-hotkeys-hook 5.4 (3 kB) | | Low | S | | **KEEP**; Escape/outside-press hooks instead (table above) |
| Focus management | Radix dialogs trap focus; no hand-written trap | focus-trap, `inert` | | | | | **KEEP** |
| Clipboard / download | 5 and 7 copies | platform `navigator.clipboard` | | Low | S | ~60 lines | **REPLACE-NOW** with `lib/util/clipboard.ts`, `lib/util/download.ts` once the UI-kit migration of those components is merged |
| Retry / rate limits | `lib/sync/retry.ts` (policy), `save-queue`, better-auth rate limits, per-feature counters | p-retry 9.0, exponential-backoff | | High (deliberate, testable clock) | | | **KEEP** |
| Logging | 31 `console.*` | pino 10.4 | | Low | S | | **KEEP** (no log pipeline to feed) |
| Env parsing | 68 `process.env` reads of 42 variables in 30 files, no schema | `@t3-oss/env-nextjs` 0.13 (1 kB, MIT) or a zod schema (zod is in) | | Low-medium (start-up failures on bad env) | M | typos caught at start | **REPLACE-LATER**: one `lib/env.ts` zod schema, no new dependency |
| Duplicate / boundary tooling | — | jscpd 5.4.3 (added, dev), madge (in), dependency-cruiser 18.9, eslint-plugin-boundaries 7.4 | | | | | jscpd **added**; boundaries done with the built-in `@typescript-eslint/no-restricted-imports` (no new plugin) |

Platform features already in use: `Map.groupBy` (19), `AbortSignal.timeout` (14), `.at(-1)` (38), `structuredClone`, `Intl.DisplayNames`/`RelativeTimeFormat`/`PluralRules`, CSS `field-sizing` (Baseline June 2026). Not yet: `<dialog>`, `popover=` (Radix covers these), `Intl.ListFormat` (the "A, B and C" joins in `lib/ops/history-text.ts` and `describe()` texts could use it), `Set.prototype.intersection` (needs the ES2025 lib in `tsconfig.json`).

### Roadmap, in order

Waves can run in parallel within themselves; each item is one PR with its tests.

1. **Now (done in this audit):** guardrails; `lib/util/stored.ts`; `lib/util/html.ts`; the `lib/ops` import cycle.
2. **Next, low risk, `lib/` only:** `lib/http.ts` + `lib/ops/http.ts` (`errorOf`, `askService`: 3 verbatim copies on the server); `lib/query-keys.ts` for `graph`, `history`, `places`, `stories`; nanoid for the 3 hand-made ids; `collator(lang)` everywhere (behaviour fix); one email check with zod.
3. **After the UI-kit migration lands:** clipboard/download helpers; `useEscape`/`useOutsidePress`; `lib/media.ts`; the two remaining cycles (`MarkerBadge`, `lib/sync/session.ts`); the kit's `person-row` violation; storage helpers in `lib/smart/*`, `panel-size`, `place-map`, `print-dialog`.
4. **Splits of the big files** (table above), one file per PR, starting with `family-app.tsx` and `map-view.tsx` (hooks out, no behaviour change, the UI checks `layout`, `width-914`, `map` as the net).
5. **Evaluate with measurements:** list virtualisation (perf budget on a large fixture), pragmatic-drag-and-drop for the page tree, papaparse, `BlockList` for the SSRF guard, `lib/env.ts`.

Never swap without a strong reason: the importers, `zip-guard`, the sync engine and save queue, the genealogical layout, the search engine, data migrations.

## Safe first steps taken

| Step | Before → after | Tests | Bundle |
|---|---|---|---|
| 1. Marker checks (`checkMarkers`, `knownKinds`, `identityMarkersOn`, `cardsWith`) moved from `lib/ops/genogram.ts` to `lib/ops/marker-check.ts`; `genogram.ts` re-exports them, so no caller changed | import cycles 3 → 2; `genogram.ts` 218 → 185 lines | `genogram`, `marker-icons` suites unchanged and green | server only |
| 2. `lib/util/stored.ts`: `readStored`/`writeStored`/`removeStored` and `storedValue` (one cached value, listeners, JSON write). `chart-layers`, `map-layers`, `legend-open`, `chat-store` use it; same keys, same saved JSON | 4 hand-written stores (listeners + try/catch + cache ×5) → 1 helper; the four files: 67 lines removed, 24 added (+ the 48-line helper) | `tests/stored.test.ts`: refusing storage, no storage, one snapshot, listeners, unchanged keys and saved shape read back by a new page; mutation-checked | client −39 bytes minified over the touched files |
| 3. `lib/util/html.ts` `escapeHtml`: one escaper for the person sheet, the family file and the chart SVG (the SVG one now also escapes `'`, which renders the same) | 3 copies → 1 | `tests/util-html.test.ts`, `chart-svg`, `family-file`, `person-sheet` green | ±0 |
