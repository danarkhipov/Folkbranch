# Module map

How the code is divided, what each part offers the others, and which way imports may point. New code follows this; `pnpm audit:modules` measures it (domain rules in `scripts/audit-modules.mjs`, `DOMAINS`), ESLint enforces the boundaries, and `tests/modularity.test.ts` keeps the numbers from growing. Why and how much: [MODULARITY.md](MODULARITY.md).

## Layers

```mermaid
flowchart TD
  app["app/ (routes, pages, API handlers)"] --> components
  app --> lib
  components["components/ (feature UI)"] --> kit["components/ui (the kit)"]
  components --> lib
  kit --> shared
  lib["lib/ (domains: pure logic, ops, server)"] --> shared["lib/util, lib/types, lib/utils (shared kernel)"]
  ops["lib/ops (the one write path)"] --> db["lib/db (server only)"]
  lib --> ops
  components -. "types only" .-> ops
  components -. "never" .-x db
  kit -. "never" .-x components
  lib -. "never" .-x components
```

Enforced by ESLint (`@typescript-eslint/no-restricted-imports`, see `eslint.config.mjs`):

| From | Must not import | Why |
|---|---|---|
| `lib/**` | `components/**`, `app/**` | `lib/` is below the UI: server code, agents and tests use it without React screens |
| `components/**` | `app/**` | pages compose components, not the other way |
| `components/**`, `lib/client.tsx`, `lib/use-*.ts`, `lib/sync/**` | `lib/db/**`, `lib/sync-server/**`, `lib/*-server`, `better-sqlite3`, `sharp`, `yauzl`, `yazl`, `nodemailer`, `server-only`, `node:*` (type imports allowed) | browser code asks the server through the API |
| `components/ui/**` | feature components (`@/components/*` outside `ui/`, `../x`) | the kit gets what it shows through props and children |

Existing breaks are recorded in `eslint-suppressions.json`; only new ones fail. `scripts/audit-modules.mjs` also follows every `'use client'` file through its imports and fails the ratchet if one reaches a server-only module, which a per-file lint rule cannot see.

## Domains and their public surface

A domain's files may import each other freely. From outside, use the listed entry points; anything else is internal and may change.

| Domain | Files | Public surface (import these) |
|---|---|---|
| shared kernel | `lib/util/*`, `lib/types.ts`, `lib/utils.ts`, `lib/op-error.ts` | `stored` (browser storage), `html` (escaping), `Graph`/`Person` types and `personName`/`yearOf`, `cn` |
| ui-kit | `components/ui/*` | the components listed in [UI-KIT.md](UI-KIT.md) |
| i18n | `lib/i18n*.ts`, `lib/languages.ts` | `t`/`translate`, `collator(lang)`, `LANGUAGES` |
| people | `components/person-*`, `lib/{names,name-match,avatar,fact-kinds,claims,family-dates,date-*,dates-*}.ts`, `lib/search/*`, `lib/ops/{people,people-search,contacts,search,media}.ts` | `getGraph` (`lib/ops/people`, the reader's view), `dates-format`, `search/engine` |
| relations | `lib/kinship*.ts`, `lib/ops/{kinship-case,merge-people}.ts`, `merge-dialog`, `link-panel` | `Family` (`lib/kinship`), `lib/kinship-words` |
| genogram (markers, ties, legend) | `lib/genogram*.ts`, `lib/{marker-,tie-}*`, `lib/legend-*`, `lib/ops/{genogram,marker-check,ties}.ts`, `components/{genogram*,marker-*,tie-*,legend-*}` | `lib/genogram` (catalogue, `shownToReaders`), `lib/genogram-ties`, `lib/ops/genogram` |
| chart | `lib/graph/*`, `lib/{chart-*,selection}.ts`, `components/{graph-*,chart-*,fan-chart,family-overview}` | `layoutFamily`, `lib/graph/select`, `chart-layers` |
| pages | `lib/page-*`, `lib/{markdown,linkify,textformat}.ts`, `lib/ops/pages.ts`, `components/{page-*,editor-*,mention-menu}` | `lib/page-tree`, `lib/page-text`, `updatePage` via ops |
| stories | `lib/ops/{stories,story-requests}.ts`, `lib/story-questions.ts`, `lib/use-recorder.ts`, `components/{story-*,tell-screen}` | ops only |
| map and chronicle | `lib/{map-*,chronicle*,land}.ts`, `components/{map-*,chronicle-*}` | `lib/map-timeline`, `lib/chronicle` |
| places and archives | `lib/{places,place-guess}.ts`, `lib/ops/{places,place-guesses,gaps}.ts`, `components/{places-tab,place-map,point-guesses}` | `lib/places` |
| assistant and agents | `lib/agent/*`, `lib/ai/*`, `lib/{mcp,chat-store}.ts`, `lib/ops/{tools,proposals,suggest,guide,outputs}.ts`, `components/{assistant-*,ai-elements/*,review-panel}` | `lib/ops/tools` (every operation is a tool), `lib/agent/labels` |
| on-device smarts | `lib/smart/*`, `lib/faces/*`, `lib/transcribe/*` | `lib/smart/settings`, `face-client`, `speech` |
| sync | `lib/sync/*`, `lib/sync-server/*`, `lib/{save-queue,autosave,live,use-live}.ts` | `lib/sync` (`sync.mutate`), `lib/sync/react`; read [ARCHITECTURE-SYNC.md](ARCHITECTURE-SYNC.md) |
| import and export | `lib/{gedcom,gramps,import-*,zip-guard}.ts`, `lib/ops/{gedcom*,archive,family-file,auto-backup}.ts`, `lib/db/restore.ts` | `parseGedcom`/`writeGedcom`, `lib/ops/archive` |
| print and pictures | `lib/{print-*,chart-image,chart-svg}.ts`, `lib/graph/print-plan.ts`, `components/print-dialog` | `lib/print-chart` (loaded on demand) |
| access | `lib/{auth,api-auth,sign-in-*,owner-email,setup-code,sealed,server-secret}.ts`, `lib/ops/{share,tokens,privacy}.ts`, `components/{auth-screens,collaborators}` | `getActor`, `lib/ops/privacy` (every new way out for data) |
| settings | `components/settings/*`, `lib/ops/{settings,app-config}.ts` | `getSetting`/`setSetting` |
| ops core | `lib/ops/{registry,core,op-defs,merge,...}.ts` | `OPS` (`lib/ops/registry`), `dispatch` (`lib/ops/proposals`), `Actor`, `can`/`requireRole`, `mutate`, `OpError` |
| server | `lib/db/*`, `lib/api/*`, `lib/storage.ts`, `app/api/*` | `getDb`, `schema` (server only) |
| demo | `lib/demo*`, `components/demo-*` | `lib/demo-mode` |
| shell | `components/{family-app,providers,side-panels,...}`, `lib/client.tsx`, `app/*` pages | `api()`, `useApp()` |

Writes go through `lib/ops/registry.ts` whatever the domain ([FOR_AGENTS.md](FOR_AGENTS.md)).

## Where shared logic goes

- **Look first.** Before writing a helper, search `lib/util/`, `lib/types.ts`, `lib/languages.ts` (`collator`), `lib/dates-format.ts`, `lib/client.tsx` (`api`), `lib/sync/retry.ts` (`retryDelay`) and the table "Shared logic written several times" in [MODULARITY.md](MODULARITY.md).
- **Pure, domain-free helpers** (storage, escaping, ids, timing, text clipping, math): `lib/util/<topic>.ts`, one topic per file, no React, with a test in `tests/`.
- **Domain logic** used by two screens: a pure module in that domain's `lib/` files, never in a component that the other screen imports.
- **React hooks shared by several components:** next to them in `components/` (`use-*.ts`), or in `lib/` only when they wrap a `lib/` store.
- **Prefer the platform, then an installed library, then a new one.** `Intl.*`, `structuredClone`, `AbortSignal.timeout`, `Map.groupBy`, CSS `field-sizing` before anything hand-written; a new dependency only with an MIT/Apache/BSD/ISC licence, an active release and a line in [MODULARITY.md](MODULARITY.md#own-code-vs-libraries).
- **Keep files under 600 lines.** Split out hooks, parts and pure functions before adding to a big file.
