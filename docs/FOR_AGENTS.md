# Instructions for coding agents and automation

The short entry is [AGENTS.md](../AGENTS.md) at the repository root; this page holds the rules in full.

This file is for coding agents and automation working in this repository. Humans should follow it too. The full guides are [CONTRIBUTING.md](../CONTRIBUTING.md), [TESTING.md](TESTING.md) and [RELEASING.md](RELEASING.md).

## When you change what is stored

Anything that alters stored data, the archive, API or file formats, settings, or what the UI expects from a stored value must keep every released version's archives working. Check each point before you say "done" (the full policy and how the pipeline works: [MIGRATIONS.md](MIGRATIONS.md)):

1. **Old data still read.** The fixtures in `tests/fixtures/archives/` are made by the released versions' own code.
2. **An explicit, versioned, idempotent migration with a backup:** a drizzle migration for table shape (add only), a data migration in `lib/db/data-migrations.ts` for what a stored value means. Same copy (`backups/before-migration-*`), one transaction, safe to run twice.
3. **A fixture and a test** for what the old versions wrote (`scripts/archive-fixture-seed.mjs`, `tests/migration-published-versions.test.ts`).
4. **A line under Compatibility** in `CHANGELOG.md` (Unreleased).
5. **`tests/migration-published-versions.test.ts` and `tests/migration-restore-published.test.ts` pass** (they are part of `npx vitest run`).

## When you add a feature that changes data

People and agents must be able to do the same things under the same rules: the owner's assistant, an outside agent over MCP and a person on the screen. Check each point before you say "done". `tests/parity.test.ts` fails on the ones a machine can see.

1. **One write path.** The change is an operation in the registry (`lib/ops/registry-*.ts`, one file per area, merged by `registry.ts`), and its REST route is `op(...)`, not a `route(...)` that writes on its own: that one is closed to tokens. A route that must stay on the screen is listed in `UI_ONLY` in `tests/parity.test.ts`, with the reason.
2. **A tool, or a stated reason.** Every operation becomes a tool for the assistant and over MCP (`lib/ops/tools.ts`); a new tool that only reads goes into the file of its area under `lib/ops/agent-tools/`, with its answer beside it. If agents must not have it, list it in the parity test with the reason, and under "What an agent can do, and what stays on the screen" in `docs/AI_AND_FORMATS.md`.
3. **Allowed the right way.** `access` names a line of `lib/access/policy.ts`, which says who may do it, by which door, and at what risk; the assistant's question and the token's review follow from it. Use an existing line where it fits: `write` for an ordinary edit, `danger` for anything that deletes or changes many records. A new line is a decision about people: add it with its sentence, run `pnpm access:doc`, and read the new rows of `tests/access/*.txt` (`vitest -u`) before you commit them. An edit that can drop something as a side effect (a list sent back shorter, a whole text replaced) also has `takes` (`lib/ops/takes-away.ts`): what it would drop as things stand, and the deletion that makes it; add the case to `tests/access-takes.test.ts`. `describe()` says in words, with names rather than ids, what will happen; a delete says how much goes with it.
4. **No wider privacy.** An agent never decides who sees something. Keep `visibility`, `keepPrivate`, `sensitive` and the like out of `agentInput`: `dispatch` holds an agent to it over REST as well as through the tools. A new kind of anything starts hidden from readers. Reads go through the reader's view (`maskedGraph`), and a new read tool joins the reader sweep in `tests/agent-tools.test.ts`.
   The same holds for who is shown as living: an agent can neither flip `living`/`keepPrivate` nor record a death date, year or place for a living person, through any route (`add_version`, `update_person`, `update_people`, a merging import). It is enforced in `updatePerson` and in `prepare` by `assertAgentKeepsVisibility` (`lib/ops/privacy.ts`); a new operation that writes a card goes through `updatePerson`.
   A picture an agent uploads (for example `image` of `update_marker_kind`) goes through the one checker the screen uses (`checkMarkerImage` in `lib/marker-image.ts`), travels as a data URI or base64 with its type, and is never printed in `describe()`.
5. **Labels and answers.** A label in `WRITE` or `CAREFUL` and a step in `DOING` (`lib/agent/labels.ts`), in every language (`locales/*.json`, and the pair in `scripts/legacy/keys.json` and `scripts/i18n-added.json`), and an answer type in `lib/ops/outputs.ts` (for a tool that only reads, beside it in `lib/ops/agent-tools/`).
6. **Agent tests**, as in `tests/agent-eval-g.test.ts`: the assistant does it; an editor token over MCP does it; a reader is not offered it and is refused; a token whose edits go to review only queues it; the history has an entry and one undo takes it back; a reader and a reader token never receive what they may not see; `describe()` reads well. Add the tool to the cases in `tests/agent-outputs.test.ts`. If the MCP list of tools outgrows its budget in `tests/agent-eval-f.test.ts`, shorten descriptions first, then raise the budget with the measured size in the comment.
7. **Documented.** The tool in `docs/AI_AND_FORMATS.md`, and a line in `CHANGELOG.md` if people will notice.
8. **In the guide for agents.** A feature an agent can use, or must leave alone, is written into `docs/AGENT_GUIDE.md`: its area's section (and the capability map), a recipe with the real tool names, who may do it, and what an agent must never do with it. A new area of the app gets a topic in `GUIDE_AREAS` (`lib/ops/guide.ts`). Then run `node scripts/gen-agent-guide.mjs`: the guide travels inside the build as `lib/ops/agent-guide-text.ts`. `tests/agent-guide.test.ts` fails when a tool is missing from the guide, the guide names a tool that does not exist, an area has no section, or the MCP instructions outgrow their budget.

## Where things are

- `lib/ops/`: every change to data. A new operation goes in the area's `lib/ops/registry-*.ts`; its shared pieces are in `op-defs.ts`.
- `lib/db/schema.ts`: database schema, the one door to `schema-access.ts`, `schema-family.ts` and `schema-system.ts` beside it. Generate migrations with drizzle-kit and commit them.
- `lib/save-queue.ts`, `lib/autosave.ts`, `components/editor/`, `updatePage` in `lib/ops/pages.ts`: how a page is saved, retried and recovered; read [EDITOR-SAVE.md](EDITOR-SAVE.md) before touching any of them. Its API rules hold for agents too: `update_page` refuses to empty a page that has text unless `intentional: true`, refuses a document over 8 MB (`413`), and treats the same request twice as one; `delete_page` takes `ifBlank`.
- `lib/sync/`, `lib/sync-server/`, `lib/api/routes/sync.ts`: the sync engine (outbox, shared page editing, the save indicator). Read [ARCHITECTURE-SYNC.md](ARCHITECTURE-SYNC.md) first. Its routes are for the app's pages only and refuse tokens; it calls the same operations as REST, so a new write that people make on the screen goes through `sync.mutate` and an entry in `SYNC_OPS` (`lib/sync-server/push.ts`) pointing at the registry operation, never a second implementation. `pages.content` (JSON) stays the page: agents keep reading and writing it with `update_page`, and open editors merge such a write.
- `lib/sync/protocol.ts`, `lib/sync-server/compat.ts`, [UPDATE-SAFETY.md](UPDATE-SAFETY.md): the version handshake. Pages send `X-Folkbranch-Client` and get `X-Folkbranch-Server` on every `/api/v1` answer; a page's write across incompatible versions gets `426` with a `reason`. Requests with a token are never refused by it, and the API is unchanged for them. A change to what the sync routes accept raises `SYNC_PROTOCOL`, adds an upgrader and a folder of recorded payloads in `tests/fixtures/sync-protocol/`; a change to the browser outbox's records raises `OUTBOX_SCHEMA` and adds a step to `MIGRATIONS` in `lib/sync/outbox-schema.ts`. `GET /api/version` is public and says which build runs.
- `lib/ops/chats.ts`, `lib/chat-merge.ts`, `components/use-outbox.ts`: conversations with the assistant are part of the archive; what a device still holds is sent by the outbox. `lib/device-data.ts` lists everything kept on a device and what sign-out does with it.
- `lib/languages.ts`: the language registry; `lib/i18n.ts`: lookup; `locales/<code>.json`: every language's words, keyed by the English text; a new phrase goes to all of them with `pnpm i18n:phrase`; `docs/TRANSLATING.md`: how to add a language.
- `tests/`: unit and integration tests (Vitest). `tests/ui/` and `tests/e2e/`: browser checks.
- `scripts/ui-check.mjs`: runs the browser checks.
- `CHANGELOG.md`: add user-visible changes under **Unreleased**.
- `eslint-suppressions.json`: old lint findings. Only new findings fail.
- `docs/brand`: logo sources.

## Where shared logic goes

Read [MODULES.md](MODULES.md) before adding a helper or a file. In short:

- Search before writing: `lib/util/` (`stored` for localStorage, `html` for escaping), `lib/types.ts`, `collator(lang)` in `lib/languages.ts`, `lib/dates-format.ts`, `api()` in `lib/client.tsx`, `retryDelay` in `lib/sync/retry.ts`, and the table of shared homes in [MODULARITY.md](MODULARITY.md).
- A pure helper with no domain goes to `lib/util/<topic>.ts` with a test; domain logic goes to that domain's `lib/` module, not into a component.
- Imports point down: `app` → `components` → `components/ui` and `lib`; `lib` never imports `components` or `app`; the kit never imports feature components; browser code never imports `lib/db`, `lib/sync-server` or Node modules (types are fine). ESLint fails a new break (`eslint-suppressions.json` holds the old ones).
- Platform first (`Intl`, `structuredClone`, `AbortSignal.timeout`, `Map.groupBy`), then an installed library, then a new MIT/Apache/BSD/ISC one recorded in MODULARITY.md. Do not replace the importers, `zip-guard`, the sync engine, the layout or the search engine with a library.
- `tests/modularity.test.ts` fails when copied code, import cycles, boundary breaks, long files or functions, loose files or imports between areas grow. When you lower one, run `node scripts/audit-modules.mjs --baseline` and commit `docs/modularity-baseline.json`.

## Rules

- Use English only in code comments and docs. A test enforces this.
- Never commit real family data: no real names, photos, databases, archives or GEDCOM files, in code, tests, screenshots or issues. Use invented people only.
- Commits and pull requests never name an AI assistant as author or co-author. Run `git config core.hooksPath .githooks` once after cloning. CI job `authorship` checks this too.
- Never push, tag, publish, release, merge to `main` or deploy without the maintainer's explicit yes for that step. Keep work local until then.
- Aim pull requests at `develop`. The PR title becomes the squash commit, in Conventional Commits form (`feat:`, `fix:`, `docs:`, `test:`).
- Readers must never receive living people. A new read tool goes into the reader sweep in `tests/api.test.ts`.
- A feature that changes data reaches agents too: follow [When you add a feature that changes data](#when-you-add-a-feature-that-changes-data).
- Migrations only add. Never drop or rename a column or table that holds people's data.

## Verification before you say "done"

Run these in order and fix what fails.

1. `pnpm test` while you work, then `pnpm test:area <area>` for what you changed (`access` for anything that shows data).
2. `pnpm lint` and `pnpm i18n:check`.
3. `pnpm build && pnpm verify --since develop` before a pull request: the unit tests and browser checks your changes touch (`--jobs 4` runs them side by side). Screenshots go to `./ui-shots`.
4. Open `./ui-shots` and look at every screen you changed at phone size (375x812 or 390x844) and at laptop size (1440x900).
5. If you touched the map or a large list, run `pnpm check:perf` (budgets in `tests/budgets.json`). Work must not run for every person when it can run once, and no task may block the user for more than 200 ms.
6. If you added a user-visible word:
   - wrap it in `t()`, with the English text as the key (one phrase with `{placeholders}`, never a sentence glued from pieces);
   - write its line for every language in one file and run `pnpm i18n:phrase phrases.json`, then `pnpm i18n:check`;
   - keep `{placeholders}` and «quotes»; use informal "tú" / "tu", never usted or vós;
   - use the project terms, for example árbol / arbre for tree, ficha / fitxa for a person's card, familiar for relative, archivo / arxiu for archive.
7. For a bug fix, add a test that fails without the fix. Confirm it fails for the reason the bug describes.
8. If the change is visible to users, add a line under **Unreleased** in `CHANGELOG.md`, written for people who use the app.

## Final report

Say what you ran and what it showed. List each command with its result. Say what you did not run and why, for example "no Docker on this machine, so `pnpm check:full` was not run". Name the screenshots you looked at. Do not report a check as passed if it did not run.
