# Migrations: keeping every older archive working

People's archives outlive versions. Anyone can open a data folder, a restored copy or an imported file made by **any released version** (tags `v0.1.0` to `v1.9.0` and on). Nothing in it may break, change meaning or be lost.

## The rule

Every change that alters stored data, the archive, API or file formats, settings, or what the UI expects from a stored value MUST:

1. **Keep reading the data of every published version.** The fixtures in `tests/fixtures/archives/` are archives made by the released versions' own code.
2. **Ship an explicit, versioned, idempotent migration with a backup.** A change of table shape is a drizzle migration in `drizzle/` (add only: never drop or rename a column or table people's data is in). A change of what stored values mean is a data migration in `lib/db/data-migrations.ts`. Both run at start, after a restore and on opening an old data folder, and both copy the database first (`backups/before-migration-<time>/family.db`, last five kept).
3. **Add or refresh a fixture and a test.** New data a version can write: add it to `scripts/archive-fixture-seed.mjs`, regenerate with `node scripts/make-archive-fixture.mjs <tag>` for a release and say so in the pull request.
4. **Be listed in `CHANGELOG.md` under Compatibility** (in the **Unreleased** section): what happens to old data, whether going back to an older version still works, and what to do if anything.
5. **Pass `tests/migration-published-versions.test.ts`** (and `tests/migration-restore-published.test.ts`), which run in the normal `npx vitest run`.

An agent or a person must not call a change done until all five hold. The same checklist is in [FOR_AGENTS.md](FOR_AGENTS.md), [CONTRIBUTING.md](../CONTRIBUTING.md) and the pull request template.

## How the pipeline works

Opening an archive (`openAt` in `lib/db/index.ts`, used at every start) runs, in this order:

1. `applyPendingRestore`: a restore staged earlier (a copy the owner uploaded, from any version) is put in place; the archive it replaces is kept in `backups/before-restore`.
2. `migrateWithCopy` (`lib/db/safe-migrate.ts`): drizzle migrations the database has not had, after a copy of the database. Recorded in `__drizzle_migrations`.
3. `runDataMigrations` (`lib/db/data-migrations.ts`): each data migration not yet in the `data_migrations` table. When it would change anything it makes a copy first (the same function and folder as step 2, named by the schema migration it follows; a copy already made for the same step is reused), then runs in **one transaction together with its record** (`id`, `appliedAt`, a JSON summary). A stop halfway rolls everything back and the next start tries again; a second run finds the record and does nothing. A migration that finds nothing to change is only recorded, and makes no copy.

Because a restore, an import of an old archive and a first start on an old data folder all end in `openAt`, **old data is converted whichever way it arrives**. Values that arrive another way (the API, MCP tools and the assistant, GEDCOM and imports, copying or merging a page, an undo that puts an old row back) are written in the current form by the code that writes them (`Changes` in `lib/ops/changes.ts`, `normalizeIcon`), and the read-time normalisation stays as a safety net.

The archive file format (`manifest.json`, `format: 1`) does not change when only the meaning of a value changes; its `schema` field is the date of the newest drizzle migration, so an archive carrying a newer migration is refused by an older app ("comes from a newer version") instead of being opened wrongly.

## Icons: what each released version could store

A page's icon is one text column. Every released version from `v0.1.0` to `v1.9.0` wrote the same kinds of value; only the demo family's defaults changed in `v1.9.0`.

| Tag(s) | Picker (`components/person-panel.tsx` until 0.4, then `person-pages.tsx`) | Default / demo values | Other ways in |
| --- | --- | --- | --- |
| `v0.1.0` to `v0.4.0` | 12 emoji: `📖 🎖️ ✉️ 📜 🏠 📷 🎓 ⚓ 🌾 🛠️ ❤️ 🗺️` (five of them with a variation selector U+FE0F). No free input | A new page stores `''` and draws `📄`. Demo biography `📖` | agent/MCP/REST `create_page` and `update_page`: `icon` any string, stored as sent |
| `v0.5.0` to `v1.8.0` | the same 12 | the same; demo `📖 🎖️ ✉️` | the same; GEDCOM and Gramps import write no icon (`''`) |
| `v1.9.0` | the same 12 | demo family (`lib/demo-data/demo-text-*.ts`): about 58 emoji such as `🧵 📚 🔧 🏭 📓 🍎 🪵 🪑 ⚙️ 🚉`, the biography page `🧵` or `📖` | the same |

Where an icon is stored, in every one of those versions (archive format `1`; `schema` = the newest drizzle migration of that tag, 8 migrations in `v0.5.0`, 12 in `v1.0.0`, 15 in `v1.3.0` to `v1.6.0`, 16 in `v1.7.0`, 17 in `v1.8.0`, 19 in `v1.9.0`):

| Where | Path | What it can hold |
| --- | --- | --- |
| `pages.icon` | table column, text, default `''` | one emoji (maybe with U+FE0F, a skin tone, a ZWJ sequence), `''`, or anything an agent sent (text, markup, a name) |
| `history.changes` | JSON, entries with `table: "pages"`, `before.icon` and `after.icon` | the same, as a row looked when a page was made, changed or deleted; undo compares and restores it |
| `proposals.ops` | JSON, `[].args.icon` of `create_page` and `update_page`, while the draft is `pending` | the same, as an agent asked |

Nothing else stored an emoji: people, places, stories, the chronicle, tags and sources hold none; the genogram marker catalogue (`marker_kinds.icon`) first appears in the unreleased 0019 and stores Lucide names. Emoji inside a page's text (its document JSON) are the person's own words and are never touched.

### What this version does with them (`data migration page-icons-lucide`, after schema migration `0022_data_migrations`)

- every non-empty `pages.icon` that is not already `lucide:<name>` becomes the Lucide icon it stands for (`lib/icons.ts`, `normalizeIcon`): `📖` is `lucide:book-open`, `🧵` `lucide:spool`, `🎖️` `lucide:medal`; a skin tone, variation selector or joiner is ignored; people together are `lucide:users`; a flag is `lucide:flag`; anything unknown (an emoji without a counterpart, text, markup, more than 64 characters) is `lucide:file-text`. `''` stays `''` and is drawn as the default.
- the same change in the icons held by `history.changes` (so an undo still finds what it compares) and in pending `proposals.ops`.
- the record holds counts: `{ pages, converted, fallback, history, proposals }`.
- all 63 emoji the picker, the empty page and the demo of any tag could show or write have a specific icon (`tests/icons-old-versions.test.ts`); the only mapping to the plain page icon on purpose is `📄`, a sheet of paper.

### Going back to an older version

An older app opening the data folder after this migration works: it ignores the new table, and shows the stored text `lucide:book-open` where it drew an emoji (the picker still lets a person choose an emoji again). Restoring a copy made by this version into an older app is refused as "from a newer version". The copy made before the migration (`backups/before-migration-<time>/family.db`) is the way back to the old emoji.

## One root page per person (`data migration pages-single-root`, after schema migration `0022_data_migrations`)

**Decision.** A person's biography page is THE main page: every other page of that person lives inside it, as a tree with one root. Released versions (`v0.1.0` to `v1.9.0`) let a person have several pages at the top level (`pages.parent_page_id` null), next to the biography page, and the fixtures hold many such people.

**Which page is the root.** No version stored a flag, a kind or a creation time for it, and a title is free text in any language, so the rule uses what always exists: the root is the person's first top-level page by `position` (ties by `id`). The biography page is the first page made, so it has the smallest position; the demo family and a GEDCOM note make it first as well. A page counts as top-level when its parent is null or is not one of the same person's pages (an older version allowed a dangling or foreign parent; the tree has always drawn such a page at the top). The rule is `rootOf` / `singleRootPlan` in `lib/page-root.ts`, used by the migration, the write path and the client alike. If a person has top-level pages and none looks like a biography, the first is the root; if there are none, nothing changes.

**What the migration does, per case** (one transaction, with its record; the copy is the shared `backups/before-migration-<time>/family.db`, made before the first data step that has something to change; nothing to change means only a record):

| Person has | Result |
| --- | --- |
| no pages, or one top-level page (with any subtree) | untouched |
| several top-level pages | the first stays the root; each other top-level page gets `parent_page_id` = the root and a new `position` after the largest position among the root's children (or the root's own when it has none), one step apart, in their old order (position, then id). Their subtrees are not touched |
| a page with a dangling or foreign parent | counted as top-level, as above (this also repairs the dangling parent) |
| a cycle with no top-level page in it | left exactly as it is |

Only `parent_page_id` and `position` of those pages change: ids, titles, icons, documents, `updated_at` and the pages under them stay as they were. The record holds `{ people, withSeveral, moved }`. It is idempotent (after it every person has one top-level page, so a second run finds nothing) and a stop halfway rolls back (`tests/migration-published-versions.test.ts` kills it with the `reparent` hook).

**Other ways in** are coerced at write time in `Changes` (`lib/ops/changes.ts`), so an old client, an import, an undo or a merge cannot bring a second root back: a page inserted with no parent, or moved with `parentPageId` null, goes inside the root, last (`create_page`, `move_page`, `update_page`, GEDCOM notes, a copy, an undo of an old move or of a delete). A merge of two cards keeps the kept card's root and puts the other's inside it. Deleting the root is refused (400) while the person has other pages; as the only page it can be deleted (the person then has no pages, and the next first page is the root). In the client `lib/page-tree.ts` reads any leftover top-level page as inside the root, nothing is dropped beside or above the root, and the move list offers the root as the top destination.

**Going back.** An older app opening the data shows the moved pages nested inside the main page and works as before. The copy in `backups/before-migration-<time>/` has the old top-level pages.

## The assistant's conversations (schema migration `0024_assistant_chats`)

One new table, `assistant_chats`, one row for each conversation of each account (`lib/ops/chats.ts`). Nothing else changes and no data step runs; the usual copy of the database is made before it. A conversation is deleted with its account. It is in the database, so it goes into the full archive copy and comes back on a restore. Versions before 1.13.0 kept conversations in the browser: each browser sends its own at the next sign-in and lets its copy go when the server confirms it (`lib/chat-store.ts`).

**Going back.** 1.12.0 opens the data folder and keeps working; it ignores the table, and shows only what a browser itself still holds. A copy downloaded from 1.13.0 is refused by 1.12.0 as "from a newer version".

## Fixtures

`tests/fixtures/archives/<tag>/` holds, per released version, `family.db.gz` and `manifest.json` (a few people, pages, photos and a story) and, for `v1.0.0`, `v1.5.1`, `v1.6.0`, `v1.8.0` and `v1.9.0`, `large.db.gz` and `large.manifest.json` (15 people, 480 pages up to 8 levels deep with explicit sibling order, long titles, empty pages, headings, lists, quotes, photos, mentions, links, unverified marks, citations and tags, text in several scripts and with emoji inside, very long documents). They are made by the tag's own code: `node scripts/make-archive-fixture.mjs v1.9.0` (or `--all`). See `tests/fixtures/archives/README.md`.

What the tests check for each: it opens; the same persons, relations, pages, stories and photos with the same ids; the same pages, titles, owners, stamps, parents, order, depth and document bytes with only the icon changed; every icon a valid `lucide:<name>`; a copy exists with the old icons in it; the migration is recorded, idempotent and does not copy twice; a stop halfway leaves the archive as it was; a restore of the old version's own copy, an export and a restore again, and an undo of an old history entry all work; it is quick (the large family opens in well under a few seconds).

## Adding a migration

1. Decide: table shape (a drizzle migration: edit `lib/db/schema.ts`, `pnpm exec drizzle-kit generate --name <name>`) or the meaning of stored values (an entry in `DATA_MIGRATIONS`, with `scan` that counts what it would change and `run` that changes it; both read and write through the SQLite handle, in one transaction, and must be safe to run twice).
2. Keep writing the new form everywhere, and keep the read-time safety net.
3. Put what an old version writes into `scripts/archive-fixture-seed.mjs`, regenerate the fixtures of the tags that matter, extend `tests/migration-published-versions.test.ts`.
4. Add the Compatibility line to `CHANGELOG.md`.
