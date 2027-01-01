# Working on Folkbranch

The one entry for anyone changing this code, person or tool. Folkbranch is a self-hosted family archive: Next.js 16
(App Router), React 19, TypeScript, SQLite (drizzle), Tailwind 4.

## Before you change something

| Read | When |
|---|---|
| [docs/FOR_AGENTS.md](docs/FOR_AGENTS.md) | always: the rules for changes to data, privacy, and what to check before "done" |
| [docs/MODULES.md](docs/MODULES.md) | to find where code lives and which way imports may point |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | how the parts fit: storage, layout, live updates, models |
| [docs/ACCESS.md](docs/ACCESS.md) | before a new route, tool or screen that shows data |
| [docs/EDITOR-SAVE.md](docs/EDITOR-SAVE.md) | before touching how a page is saved |
| [docs/TESTING.md](docs/TESTING.md) | which tests to run when |
| `node_modules/next/dist/docs/` | before using a Next.js API: these docs match the installed version |

Never lose what a person wrote, never show a reader a living relative, and never commit real family data.

## Commands

```bash
pnpm dev:local                  # the app on an invented family, signed in (--prod after pnpm build)
pnpm test                       # the fast set: after every change
pnpm test:area map              # one area's tests, slow ones included (chart, data, pages, print, sync, …)
pnpm lint && pnpm i18n:check    # types, rules, translations
pnpm verify                     # everything before a release, browser checks included
pnpm i18n:phrase phrases.json   # a new phrase in every language at once
```

## Where things are

| Folder | What |
|---|---|
| `app/` | pages and API routes (thin) |
| `components/` | screens; `components/ui/` is the kit; areas with a folder have a README (`editor/`, `map/`, `print/`); the assistant is `assistant-*` |
| `lib/ops/` | the one place data changes (`registry-*.ts`, one file per area) and every agent tool (`tools.ts`, the reading ones in `agent-tools/`) |
| `lib/db/` | the database: `schema.ts` re-exports `schema-{access,family,system}.ts`; migrations are in `drizzle/` |
| `lib/graph/` | the chart's layout (`family-layout/`) |
| `lib/demo-data/` | the invented demo family |
| `tests/` | unit and integration tests; `tests/ui/` browser checks; `tests/e2e/` whole-install scripts |

A file over 400 lines, a function over 150 or a new file loose in `lib/` or `components/` fails
`tests/modularity.test.ts`: give new code an area's folder.
