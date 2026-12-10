# Archives made by the released versions

Each folder is one release tag. The data in it was written by **that tag's own code** (its `lib/ops` and `lib/db`, with its own drizzle migrations), not by hand:

- `family.db.gz` and `manifest.json`: a small family (3 people, a handful of pages with the icons that version's picker offered, two photos, a story, nested pages with explicit order, one icon change in the history).
- `large.db.gz` and `large.manifest.json` (tags `v1.0.0`, `v1.5.1`, `v1.6.0`, `v1.8.0`, `v1.9.0`): 15 people, about 480 pages, up to 8 levels deep, every kind of editor content, text in several scripts, long documents.
- `manifest.json` holds what the version wrote (counts, ids, icons by count, the photo files as base64, a hash of every document) so a test can tell what must come through.

Regenerate (needs the tag in this clone and the repository's `node_modules`; nothing is installed and nothing is written outside a temporary folder):

```
node scripts/make-archive-fixture.mjs v1.9.0      # one tag
node scripts/make-archive-fixture.mjs --all       # every tag in FIXTURE_TAGS
```

The script extracts the tag with `git archive` into a temporary folder, runs `scripts/archive-fixture-seed.mjs` inside it (TypeScript through `scripts/fixture-loader.mjs`), and keeps only `family.db` and the manifest. Page ids are random, so a regenerated fixture is a new, equally valid archive: commit it together with any test that names ids (the tests read ids from the manifest). The old-version icon lists are in `../old-icons/` (`node scripts/make-old-icons-fixture.mjs`).
