# Roadmap: after the genogram release

For the owner. Written 9 Dec 2026 on `t3/stand-hardening` (base `feat/genogram-markers`, about to become three stacked PRs: genogram + fixes, features, UI kit + modularity). Read-only review of the code and docs; numbers are measured unless marked "estimate". Things marked **landing in this branch** are being built in parallel: `pnpm verify`, test-server process hygiene and `pnpm review:restart`, a stale-build guard, `scripts/rehearse-release.mjs`, `scripts/smoke-deployed.mjs`, and CI changes (stacked-PR triggers, migration suite and rehearsal on fixtures, artifacts on failure).

## (a) State of the product today

The Unreleased section of `CHANGELOG.md` is large: a genogram (80 markers, 40 relationship-line kinds, own kinds, privacy rules per kind), pages as a notebook (single root, `/Page`, `@` pages, Lucide icons), collaborative page editing with offline (Yjs) plus an outbox for cards, an update-safety handshake, docked assistant with 16 new tools, print key/legend, About card, overview, one date format, opt-in install counting (`lib/stats.ts`).

| Area | What exists | Solid | Thin |
| --- | --- | --- | --- |
| Data safety / migrations | drizzle 0019–0023, data migrations `page-icons-lucide`, `pages-single-root` (`lib/db/data-migrations.ts`), copy before each step, keeps 5 copies; fixtures of every tag v1.0.0–v1.9.0 | Rules in `docs/MIGRATIONS.md`, `migration-published-versions` + `migration-restore-published` tests, rollback story | Fixtures are tiny: "large" v1.9.0 = 15 people, 480 pages, 976 history rows, 6 media (1.1 MB for all tags). No timing data on a real archive |
| Sync / collab | Outbox (`lib/sync/engine.ts`, `store.ts`), push with receipts (`lib/sync-server/push.ts`), Yjs doc store (`doc-store.ts`), SSE, switch `FOLKBRANCH_COLLAB=off` | Model-based sims (`sync-sim`, `sync-sim-versions`, mutation-checked), failure matrix in `docs/ARCHITECTURE-SYNC.md`, `tests/ui/sync-collab.mjs` | No load test with many editors; no restore-while-collaborating test; relations, people create/delete, places, stories still on REST |
| Update safety | Protocol handshake, 426 policy, outbox schema migration, stale-chunk reload, static retention in `docker-entrypoint.sh` | `tests/update-safety.test.ts`, `tests/ui/update-safety.mjs` | Old bundles faked, never served for real; npm/standalone keep no old chunks |
| Editor save | Save queue fallback (`docs/EDITOR-SAVE.md`) | Same JSON in both modes, instant switch | Two code paths to keep alive |
| UI kit | Phases 0–1 done: tokens, `Button`, `IconButton`, `Chip`, `/dev/kit` gallery, lint + inventory ratchet | Ratchet `tests/ui-inventory.test.ts` | `docs/ui-inventory.json` (8 Dec): 173 raw `<button>` (168 outside kit; the 148 quoted elsewhere is older or partial: re-run `scripts/ui-inventory.mjs`), 78 raw inputs, 15 `<details>`, 7 hand-built overlays, 19 icon sizes, 48 hex colours, 49 `!important` |
| Modularity | `docs/MODULES.md` domains + ESLint boundaries, `tests/modularity.test.ts` ratchet | 1.11 % duplication, 0 client→server leaks | 2 import cycles, 6 files > 600 lines (`map-view` 1112, `prompt-input` 932, `registry` 860, `page-editor` 649, `layout` 644), 1 layering break (`ui/person-row` → `person-mini`), `family-app` a god file |
| Agents / MCP | 88 capabilities: 58 covered, 8 in-app only, 18 people-only by design, 4 gaps (`docs/AGENT-COVERAGE.md`) | Adversarial tests, privacy refusals | Writes don't return history id; tool errors untranslated |
| i18n | 10 locales; ru/uk/pl 2953 keys, most 2943, de 2933 | `pnpm i18n:check` in CI | 80 marker + 40 tie names in 9 languages without native review |
| Tests | 234 vitest files (222 `.ts`, 12 `.tsx`): 3,238 tests, 48 s; 69 `tests/ui/*.mjs` (73 entries in `scripts/ui-check.mjs`, sequential, ~25–45 min estimate); 41 `tests/e2e/*.mjs`; 5 `tests/stability/*` (crash, failures, memory, restore, soak); fixtures: archives ×10 tags, `sync-protocol/v1`, `old-icons`, `kinship-case`, `moving` | Fast unit layer; e2e for install, upgrade, concurrent people/live/agents in CI | UI suite slow and serial; perf only weekly (`perf.yml`, map on 2,000 people) and `perf-sidebars` at 600 people; nothing at 5,000 |
| Ops | Docker + Caddy, Fly (`fly.toml`, 512 MB), Render, Railway, npm bundle; `/api/health`, `/api/version` | Health reports `state` | No error reporting, no metrics, `console.*` only (31 calls) |

## (b) Forecast: how this release most likely breaks in week one

L = likelihood, I = impact, 1–5. Ranked by L × I.

| # | Risk | L | I | Early-warning signal | Mitigation |
| --- | --- | --- | --- | --- | --- |
| 1 | **Migrations on big real archives run long inside the first request.** `getDb()` (`lib/db/index.ts`) opens and migrates lazily and synchronously; `page-icons-lucide` rewrites every `history.changes` row that mentions page icons; `pages-single-root` restructures trees. Docker `HEALTHCHECK` has `--start-period=20s --timeout=5s`, Fly `grace_period = "30s"`. A slow migration is marked unhealthy; a kill mid-way rolls back and starts again, possibly a loop | 3 | 5 | `/api/health` → 503 `{state:"migrating"}` or timeouts; container `unhealthy`; Fly deploy "failed health checks"; several new `backups/before-migration-*` folders in one day | Rehearse on copies of 2–3 real archives (`scripts/rehearse-release.mjs`, **landing in this branch**) and record time per step; add a large synthetic fixture (5k people, 20k pages, 50k history); log one line per migration step with counts and ms; raise start-period / grace to 120 s for this release; say "first start can take minutes" in Upgrading |
| 2 | **A restore is silently undone by open or offline browsers.** Restore and backup code never touch `page_ydocs`/`page_yupdates` (only `lib/db/schema.ts` and `doc-store.ts` mention them). A restored archive carries the old state with the *same* `epoch` a browser holds in y-indexeddb, so the browser's state vector sends back text typed after the backup. Half confirmed: `pnpm rehearse` shows an exported and restored archive keeps every `page_ydocs` row with its epoch (10 of 10 on the v1.9.0 large fixture); the browser merge itself is not yet reproduced | 3 | 4 | After a restore, pages show text that was not in the backup; history entries by people right after restore time | Bump every page's epoch (or clear both tables) in `applyPendingRestore` and in archive import; add a sync test "restore then reconnect"; until then, release notes: "close other tabs before restoring" |
| 3 | **SQLite write load from collaborative typing blocks the event loop.** Every Yjs POST commits a log row; every persist (2 s idle, 10 s max) writes full JSON, full Y state, history. `synchronous = FULL` (comment says "writes here are few", no longer true); better-sqlite3 is synchronous, so each fsync stalls every request. `busy_timeout = 5000` only helps against other connections (auto-backup, archive copy, `tidyDatabase`), which then wait up to 5 s | 3 | 3 | p95 of `POST /api/v1/sync/doc/:id` > 200 ms; `SQLITE_BUSY`/"database is locked" in logs; `family.db-wal` staying near `journal_size_limit`; slow chart while two people type | Measure in rehearsal with 3–5 simulated typists on a network volume; coalesce client updates (≥ 250 ms) before POST; consider `synchronous = NORMAL` (WAL-safe against crashes, not power loss) or log-only fsync policy; add event-loop-lag to diagnostics |
| 4 | **Live streams behind proxies.** Both SSE routes ping every 25 s (`lib/live.ts`, `lib/api/routes/sync.ts`) and end after 10 min: fine for Cloudflare (Proxy Read Timeout 100–125 s), Fly (60 s idle), Railway (5 min idle, 15 min cap). But our `Caddyfile` applies `encode zstd gzip` to everything, and Caddy's encoder can hold SSE events (caddy#6293). And on plain HTTP/1.1 (LAN install on port 3000, no Caddy) each tab uses `/api/events` + one `sync/doc` stream per open page: 3 tabs reach the browser's 6-connection limit and requests hang | 3 | 3 | Presence chip never appears; indicator stuck on "Saving…"; reconnect storms; Cloudflare 524 | Exclude `/api/events*` and `/api/v1/sync/doc/*` from `encode` in `Caddyfile`; `smoke-deployed.mjs` (**landing in this branch**) checks first SSE byte < 2 s with no `Content-Encoding`; later multiplex page streams into `/api/events` |
| 5 | **Old tabs and npm/standalone installs after deploy.** Tabs open today predate the handshake: they keep writing (protocol 1 is allowed) but have no stale-chunk reload; npm/standalone keep no old `/_next/static` | 4 | 2 | 404s on `/_next/static/chunks/*` in the first hours; "ChunkLoadError" reports; white editor panel | Upgrading note: "reload open tabs"; ship the stale-build guard (**landing**); optionally keep the previous build's static in the npm bundle updater |
| 6 | **Server memory from open Yjs docs.** `hub` in `doc-store.ts` unloads a doc 60 s after the last client only if `!dirty`; a page whose persist keeps failing (too large, title too long) stays dirty, in memory, with a growing `page_yupdates` log, forever. Fly VM is 512 MB | 2 | 3 | Repeating "Page … could not be written from its shared state"; RSS climbing over days; `page_yupdates` row count growing | Expose hub size and failed pages in a diagnostics endpoint; cap retries and surface "page too large" to the editor; `tests/stability/memory.mjs` with collab on |
| 7 | **Browser storage loss.** Safari deletes script-written storage after 7 days without a visit (ITP); private windows have tiny quotas; y-indexeddb grows per load (y-indexeddb#31). An outbox held offline for a week on Safari can vanish | 2 | 3 | Users report "my offline edits are gone"; indicator "not kept on this device" | Call `navigator.storage.persist()` when the outbox is non-empty; prune old `fb-page:*` stores; doc it in the Recovery section |
| 8 | **Privacy through new surfaces.** 16 new tools, sensitive markers/ties hidden from readers; Yjs state carries hidden names (readers never get it: `mayEdit`). A miss here is a real leak | 1 | 5 | A reader or view link sees a sensitive marker; agent output names a hidden person | Keep `agent-adversarial`/privacy tests in the release gate; one manual pass as a reader and a view link before tagging |
| 9 | **Abuse of new endpoints.** `/api/events` accepts any signed-in account up to a global `MAX_CLIENTS = 300`: one account can fill it and everyone gets 503. `sync/doc` takes updates up to 80 MB (base64) with no rate limit (editors only). `/api/version` is public (build string only) | 1 | 3 | 503 "too many open pages"; DB size jump | Per-account stream cap (e.g. 20); lower the update cap to a few MB; rate-limit per account |
| 10 | **Performance on large families.** Checked at 600 (`perf-sidebars`) and 2,000 (`map-reload`) people only; genogram layers, legend and overview are new | 2 | 3 | Owners with 3k+ people report slow chart or card | Add a 5k fixture to `pnpm check:perf`; evaluate list virtualisation (MODULARITY verdict EVALUATE) |
| 11 | **Print/export correctness** (PDF/PNG/SVG with the new key, Cyrillic, markers) | 2 | 2 | Issues with clipped key, missing glyphs | UI checks on print exist; add one golden-PDF text extraction test per language family |
| 12 | **i18n and accessibility gaps** (machine-translated marker names; hand-built roles, 7 hand-built overlays) | 3 | 1 | Native speakers' reports; keyboard traps | Ask one native reviewer for ru/uk/de; axe pass in the UI suite on new screens |
| 13 | **Demo and hosted cost.** Demo runs one process per slot, so sync tables are isolated; the cost risk is the assistant and memory per slot with Yjs loaded | 1 | 2 | `/stats` slots full; provider bill | Keep caps; redeploy the demo with the release (as `docs/RELEASING.md` says) |

## (c) Where to go next

### Now (before tagging the release)

- Fix risk 2 (epoch on restore/import) and risk 4 (Caddy `encode` exclusion): small, high value.
- Run `scripts/rehearse-release.mjs` (**landing**) on copies of the owner's real archives, plus a 5k synthetic one; publish the timings in the PR.
- Split the changelog: PR 1 genogram + fixes, PR 2 features (collab, update safety, pages, print/legend/About/overview, docked AI), PR 3 nothing user-facing (kit + modularity). One **Unreleased** section, sub-headed per PR, renamed at tag time.
- Gate merges with `pnpm verify` (**landing**); full UI suite once per PR head, not per push.

### Next 2 weeks

- Canary: deploy to the owner's own instance and the demo first, 48 h soak with collab on, then tag. Rollback = previous image (migrations only add) or `FOLKBRANCH_COLLAB=off` for collab-only trouble; both written in Upgrading.
- Observability, privacy-first: local "Copy diagnostics" (version, state, hub size, failed persists, outbox counts, last errors without content) in Settings and About; opt-in error counts riding on the existing stats ping (`lib/stats.ts`, `docs/PRIVACY.md` lists every field).
- UI kit phase 2 leftovers and phase 3: `Row`, `Section`, `Tabs`, `Segmented`, `ChoiceCard`, `EmptyState`; ratchet raw buttons down.
- Modularity wave 2: `lib/http.ts` + `lib/ops/http.ts`, `lib/query-keys.ts`, nanoid for 3 hand-made ids, `collator(lang)` everywhere; break both cycles (`lib/sync/session.ts`, `components/marker-badge.tsx`); fix `ui/person-row`.

### Next quarter

- UI kit phase 4 (overlays: Dialog, Popover, Menu, Combobox, Panel, Tooltip; move the 7 hand-built overlays onto the kit) and phase 5 cleanup: CSS cascade layers (`@layer tokens, kit, features`) to retire the 49 `!important`, one icon scale, tokens for the 48 hex colours.
- Split god files one per PR: `family-app.tsx`, `map-view.tsx` (hooks out), `lib/ops/registry.ts` by area, `page-editor.tsx` marks; trim vendored `prompt-input.tsx`.
- Libraries per MODULARITY verdicts: REPLACE-NOW (ids, collator, one email check, clipboard/download helpers); REPLACE-LATER (`BlockList` SSRF guard, `lib/env.ts` zod schema, `idb` for `face-id.ts`); EVALUATE with numbers (`@tanstack/react-virtual`, pragmatic-drag-and-drop, papaparse). KEEP the importers, layout, search, sync engine.
- Sync coverage: move relations, people create/delete, page tree moves, places, stories onto the outbox; readers' live view of a typed page (scrubbed projection); one multiplexed SSE stream per tab.
- Agent gaps: writes return their history id; translated tool errors; `create_place` duplicate warning.
- Hosted collaboration: per-family process like the demo router, with backups and the same image.

### Concrete tasks

| Id | Task | Size | Owner | Acceptance criteria |
| --- | --- | --- | --- | --- |
| R1 | **Done** (`tests/sync-restore.test.ts`): New epoch for every page on restore and archive import | S | sync agent | Test: type after backup, restore, reconnect a browser holding newer state → page equals backup, browser text goes to Recovery |
| R2 | **Done** (Caddyfile, `install.sh`, `docs/SELF_HOSTING.md`, `tests/live-cap.test.ts`, smoke): Exclude SSE paths from `encode` in `Caddyfile`; doc for nginx/Traefik | S | release agent | `curl -N` through Caddy shows no `Content-Encoding` and an event within 2 s; `smoke-deployed.mjs` checks it |
| R3 | Rehearse on real archive copies + 5k synthetic fixture; per-step migration timing log | M | test-stand agent | Report with ms per step; worst case under health grace, or grace raised in `Dockerfile`/`fly.toml` |
| R4 | **Grace raised** (Docker 180 s, Fly 180 s, Railway 300 s); the step log is still open: Raise health start period for this release; log "migrating step N/M" | S | release agent | Container stays `starting`, not `unhealthy`, on the 5k fixture |
| R5 | Collab write-load test: 5 typists, network-volume latency injected | M | sync agent | p95 doc POST < 200 ms, no `SQLITE_BUSY`, event-loop lag < 100 ms; decision on `synchronous` recorded |
| R6 | **Per-account cap done** (6 lines, `tests/live-cap.test.ts`); the update size cap and the rate limit are open: Per-account SSE cap; doc update size cap to ~4 MB; rate limit | S | sync agent | Tests: 21st stream from one account refused, others unaffected |
| R7 | Dirty-doc failure handling: surface "page too large", cap retries, expose hub stats | S | sync agent | `stability/memory.mjs` with collab shows flat RSS over 1 h |
| R8 | `navigator.storage.persist()` + prune unused `fb-page:*` stores | S | sync agent | Unit test with fake-indexeddb; Recovery shows "kept on this device: yes/no" |
| R9 | Diagnostics panel + opt-in error counts in stats ping | M | release agent | No content, names or ids leave; payload pinned by test; PRIVACY.md updated |
| R10 | Changelog split and release notes per stacked PR | S | docs agent | Each PR has its own sub-section; Upgrading names reload, slow first start, `FOLKBRANCH_COLLAB=off` |
| R11 | UI kit phase 3 (`Row`, `Section`, `Tabs`, `Segmented`, `ChoiceCard`, `EmptyState`) | M | UI-kit agent | Inventory: raw buttons ≤ 120, choice controls 3 kinds; screenshots before/after; ratchet lowered |
| R12 | UI kit phase 4 overlays on the kit (Radix), 7 hand-built overlays moved | L | UI-kit agent | `handBuiltOverlays` = 0; keyboard and focus checks in UI suite; no new `z-*` values |
| R13 | Phase 5: cascade layers, icon scale, colour tokens | M | UI-kit agent | `!important` ≤ 10, icon sizes ≤ 6, hex colours outside tokens ≤ 10 |
| R14 | **Cycles done** (`lib/sync/session.ts`, `components/marker-badge.tsx`, cycles 0); `person-row` layering is open: Break both import cycles, fix `person-row` layering | S | UI-kit agent | `modularity-baseline.json`: cycles 0, layering 0 |
| R15 | Shared helpers: `lib/http.ts`, `lib/query-keys.ts`, ids, collator | M | docs agent + UI-kit agent | jscpd ≤ 1.0 %; no inline `['graph']` keys; collator order test per language |
| R16 | Split `family-app.tsx` and `map-view.tsx` | L | UI-kit agent | Files over 600 lines ≤ 4; UI checks `layout`, `width-914`, `map` green |
| R17 | 5k-person perf budget in `pnpm check:perf` | M | test-stand agent | Card opens < 300 ms at 4× CPU on 5k; weekly job reports trend |
| R18 | Native review of marker/tie names (ru, uk, de first) | S | docs agent | Reviewed keys marked in `locales/glossary` |

### 5 decisions the owner must take

1. **How to number the three PRs.** (a) one release after all three merge; (b) PR 1 + PR 2 as 1.10.0, PR 3 later as 1.11.0; (c) three releases. *Recommend (b)*: users get the features once, and the refactor ships after a week of real use, so a refactor bug cannot hide behind the migration and collab changes. Stays 1.x.
2. **Collaborative editing on by default in the first release?** (a) on; (b) off, opt-in by `FOLKBRANCH_COLLAB=on` for one release; (c) on, after a 48 h canary on your own instance and the demo. *Recommend (c)*, and only with R1 and R2 done; the save-queue fallback makes `off` an instant, lossless rollback.
3. **How much diagnostics to collect.** (a) none; (b) local "Copy diagnostics" only; (c) (b) plus opt-in anonymous error counts on the existing daily ping. *Recommend (c)*: you are blind in week one otherwise, and the stats ping already has the consent switch and a pinned payload.
4. **Overlays: Radix or native `<dialog>`/Popover API.** (a) keep Radix in the kit; (b) move to native now; (c) Radix now, native popovers only for simple non-modal hints later. *Recommend (c)*: MODULARITY already says KEEP Radix; native anchor positioning is not complete everywhere, and focus handling is solved.
5. **Hosted collaboration: when and how.** (a) not this quarter; (b) per-family processes on the demo-router pattern; (c) a multi-tenant server (needs Postgres-style changes). *Recommend (b) after the 1.10 soak*: it reuses the demo router, one SQLite per family, no data model change, and "you own your archive" stays true (export any time).

## Sources

- Caddy encode and SSE: https://github.com/caddyserver/caddy/issues/6293 ; https://server-sent-events.com/sse-protocol-fundamentals-architecture/proxy-and-cdn-configuration-for-sse/configuring-caddy-and-traefik-for-sse
- Cloudflare timeouts (Proxy Read Timeout 125 s, 524): https://developers.cloudflare.com/fundamentals/reference/connection-limits
- Railway HTTP limits (15 min, 5 min idle): https://docs.railway.com/networking/public-networking/specs-and-limits
- Fly idle timeout 60 s and `TCP_USER_TIMEOUT`: https://community.fly.io/t/60-second-timeout-for-http-server/1243 ; https://community.fly.io/t/fly-proxy-resets-a-stalled-http-stream-after-30s-on-edge-and-flycast-hops-http-options-idle-timeout-has-no-effect/28755 ; https://docs.fly.io/reference/configuration
- y-indexeddb growth: https://github.com/yjs/y-indexeddb/issues/31 (cited in `docs/ARCHITECTURE-SYNC.md`)
