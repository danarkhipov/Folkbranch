# Upgrade matrix: does an update keep everything an old version wrote?

For a release candidate, this answers: *a family that was kept with version X, updated to this version, goes back to X, is restored
from X's archive copy: what is lost, what changed, what is only different on purpose?* Everything runs on **invented data** (the
Sokolovs); no real archive is read. Nothing is installed globally; dependencies are this clone's `node_modules`.

```
# every released tag → the two candidates (a few minutes, one process, ~100 MB of temp files)
node tests/upgrade/run.mjs --from all --to release/A-final3-1.12.0,release/B-final3-1.13.0 --out /path/to/out
node tests/upgrade/run.mjs --from v1.9.0,v1.11.0 --to HEAD                  # a few tags, the current checkout

# the schema-migration lists are a prefix of the target's (same names, times, SQL)
node tests/upgrade/journal.mjs release/B-final3-1.13.0

# the genogram marker and line catalogues: ids kept, groups moved, groups new
node tests/upgrade/catalogue-compare.mjs v1.10.0 v1.11.0 release/B-final3-1.13.0

# the real server (`next start` of a built checkout) started on each snapshot, one after the other (A then B)
node tests/upgrade/http-matrix.mjs --out /path/to/out --apps A=/path/to/checkoutA,B=/path/to/checkoutB --port 3840

# going back after the newer release was used (its markers on cards): what the older release still does
node tests/upgrade/scenario-back.mjs --out /path/to/out --old v1.11.0 --new release/A-final3-1.12.0

# a table: version × target, with back / restore / undo / GEDCOM columns
node tests/upgrade/report.mjs /path/to/out

# the comparison itself can fail: damage a dump in nine ways and see each one reported
node tests/upgrade/selftest.mjs /path/to/out/v1.11.0/snapshot/family.db
```

## What `run.mjs` does for each old tag

1. **seed** (`seed.mjs`): the tag is taken out with `git archive` and its **own code** writes a family: 22 people in three
   branches, all relation kinds, pages (trees, several top-level pages, rich text, mentions, images), photos and avatars, stories,
   places, views (branches) and hand placements, share links, invites, API tokens, proposals, the chronicle, genogram markers (every
   marker of that release's catalogue, own kinds, a hidden built-in), relationship lines, shared-editing rows, settings (old
   assistant key copy, speech minutes), accounts with sessions, the server secret. Tables and columns a release does not have are
   skipped, and the seed log says which. The result is the **snapshot** (kept in `OUT/<tag>/snapshot`) and, as neutral JSON, the
   **golden dump** (every table, rows sorted by key, blobs as hashes).
2. **update**: a copy is opened the way a start does it (`openAt`: pending restore, schema migrations, data migrations) by each target,
   directly and chained (X → A → B).
3. **compare** (`compare.mjs`): every old row, column and value against the new database. The only differences accepted are the ones
   the migrations are meant to make, each counted and named: icons → `lucide:<name>`, former top-level pages inside the main page,
   icon values inside `history.changes` and `proposals.ops`, `proposals.token_*` → `author_*`. Anything else is a finding. Files
   (photos, the server secret) by hash. The target's own reads (people, relations, every page's text, stories, GEDCOM, what a
   reader sees) against the old release's.
4. **copy**: the `backups/before-migration-*` copy made by the update is the old database.
5. **undo**: what the old release could take back from its own history (oldest and newest 20 entries), the new one must too.
6. **back**: the updated folder opened by the old release, which reads it and writes to it.
7. **restore**: the old release's own archive copy restored by the target (staged, then applied at start), compared; what an archive
   copy leaves out on purpose (sessions, keys, shared-editing state) is counted separately.
8. **forward**: the target's archive copy restored by the old release (refused as "newer version" is the right answer when the
   schema moved) and a GEDCOM file the old release exported, imported by the target (into an empty folder and merged over the same
   family).

Exit code 1 when anything is lost, changed unexpectedly, or does not open. The report is `OUT/<tag>/result.json` per tag and
`OUT/summary.json`.

## What it cannot see

- Content real people wrote that this seed does not (rare editor blocks, huge archives, odd characters). `tests/fixtures/archives`
  and `tests/migration-published-versions.test.ts` cover a large family up to v1.9.0.
- Browser state: chart layers (`localStorage`), the offline cache and service worker, unsent changes in IndexedDB. These need real
  browsers that were open on the old version.
- An archive that went through builds that are not tags (a branch, a dev build with its own migrations).
- A host's own update steps (Railway, Render, Docker): only the app's start is exercised.

## Adding to it

New data a version can write → add it to `seed.mjs` (only through tables and columns, so older tags skip it by themselves).
A change that is meant to alter stored values → add the expectation to `compare.mjs` (`RENAMED`, the icon and page rules) with the
reason; without it the matrix reports the change.

## Open and edit old pages in a real browser

Use a dedicated output folder and a free local port. The runner recreates only its own
`editor-PORT` copy inside each synthetic snapshot's parent directory. Keep the extracted
trees for the post-edit rollback. The built checkout defaults to this repository and can
be overridden with `UPGRADE_APP`.

```sh
export FOLKBRANCH_TELEMETRY=off
OUT="$PWD/.local/editor-matrix"
node tests/upgrade/run.mjs --from v1.10.0,v1.11.0 --to HEAD --out "$OUT" --keep-work
REOPEN=1 node tests/upgrade/editor.mjs "$OUT" 3895 v1.10.0 v1.11.0
node tests/upgrade/editor-check.mjs "$OUT"/v*/editor-3895-after.json
```

The browser reads four card tabs and the biography, edits a given name and each page
title, waits for the server and collects DOM evidence and selected screenshots. Use
`SMOKE=5` for the first five tasks, or `PAGE_IDS=id1,id2` to repeat selected pages on
the same snapshot. The checker compares the old fields recursively, verifies decoded
images, names in GEDCOM, people and pages in the ZIP, and hashes read by the old
version before it writes again. The media file for audio and video is a placeholder.
The checker does not verify playback, every card control, or the layout of the chart.
