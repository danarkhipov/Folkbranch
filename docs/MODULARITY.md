# Modularity

How the code is kept in pieces a reader can hold, what is measured, and where own code meets libraries. Where code lives:
[MODULES.md](MODULES.md).

## What is measured, and only goes down

`tests/modularity.test.ts` runs `scripts/audit-modules.mjs` and compares it with `docs/modularity-baseline.json`:

| Measure | Rule |
|---|---|
| Copied code (jscpd, 3+ lines and 40+ tokens) | the share may only go down |
| Import cycles | none |
| Boundary breaks (`lib` into `components`, the kit into features, UI into the database, server code in a `'use client'` file) | no new one |
| Files over 400 lines, functions over 150 | recorded with their sizes; none may grow, no new one may appear |
| Files loose in `components/` and `lib/` | only fewer: a new file goes into its area's folder |
| Imports from one area into another | per pair of areas, only fewer; the kit, translations and the shared kernel are not areas |

When a change lowers numbers or moves files, record it: `node scripts/audit-modules.mjs --baseline`, and commit the file.
`pnpm audit:modules` prints the whole picture.

Data is not code: the demo family's tables (`lib/demo-data/`) are over 400 lines and stay.

## Shared logic: look here first

| Job | Home |
|---|---|
| Storage in the browser | `lib/util/stored.ts` |
| Query keys | `lib/query-keys.ts` |
| Errors from `fetch`, the server's health | `lib/http.ts`; server calls outwards: `lib/ops/http.ts` |
| Retry pauses | `retryDelay` in `lib/sync/retry.ts` |
| Ids | `newId` in `lib/util/id.ts` |
| Escaping, downloads, the clipboard | `lib/util/html.ts`, `download.ts`, `clipboard.ts` |
| Sorting names, comparing written words | `collator(lang)` in `lib/languages.ts`, `lib/util/fold.ts` |
| Dates | `lib/dates-format.ts`; a real calendar date: `lib/date-valid.ts` |
| Family rules (alive, links, same person, kinship) | [MODULES.md](MODULES.md) |

## Own code vs libraries

The decisions of the audit of 9 December 2026 (line counts are from that day). Sizes are minified+gzip from bundlephobia; only MIT, Apache-2.0, BSD and ISC are considered. "Risk" is risk to behaviour, tests and stored data. Effort: S = hours, M = a day or two, L = a week. A new dependency gets a row here.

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
| Map | Leaflet (in); own canvases, stacking `lib/map/map-layout.ts` 137 (hysteresis), Mercator `map-motion.ts` 96 | supercluster 9.1 (4 kB, ISC), MapLibre | | Medium | M | | **KEEP**: stacks are by town with sticky anchors, not clusters |
| Chart layout | `lib/graph/family-layout/`, `order.ts`, `tracks.ts` 83, on dagre (in) | d3-dag 2.0 (42 kB, MIT), elkjs (EPL/GPL: excluded), d3-hierarchy (trees only) | | High: families are not trees; quality tests on geometry | L | negative | **KEEP** |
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
| Env parsing | 68 `process.env` reads of 42 variables in 30 files, no schema | `@t3-oss/env-nextjs` 0.13 (1 kB, MIT) or a zod schema (zod is in) | | Low-medium (start-up failures on bad env) | M | typos caught at start | **REPLACE-LATER**: one zod schema for the environment, no new dependency |
| Duplicate / boundary tooling | — | jscpd 5.4.3 (added, dev), madge (in), dependency-cruiser 18.9, eslint-plugin-boundaries 7.4 | | | | | jscpd **added**; boundaries done with the built-in `@typescript-eslint/no-restricted-imports` (no new plugin) |

Platform features already in use: `Map.groupBy` (19), `AbortSignal.timeout` (14), `.at(-1)` (38), `structuredClone`, `Intl.DisplayNames`/`RelativeTimeFormat`/`PluralRules`, CSS `field-sizing` (Baseline June 2026). Not yet: `<dialog>`, `popover=` (Radix covers these), `Intl.ListFormat` (the "A, B and C" joins in `lib/ops/history-text.ts` and `describe()` texts could use it), `Set.prototype.intersection` (needs the ES2025 lib in `tsconfig.json`).
