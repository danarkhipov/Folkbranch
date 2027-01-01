# Demo data

The invented family the demo and "Load the demo family" use. No code that runs a feature lives here: `lib/demo.ts`
(`loadDemo`) is the one entry that turns these tables into people, pages, portraits and places.

| Files | What |
|---|---|
| `demo-family.ts`, `demo-family-types.ts` | the family: every person, date, place and union, shared by all languages |
| `demo-text*.ts` | the words of each person's pages, English and Russian |
| `demo-local-*.json` | the Spanish and Catalan words |
| `local/<lang>.json` | the words of every further language: page texts, notes, captions and places; Ukrainian also the names in Cyrillic |
| `demo-art.ts`, `demo-portraits.ts`, `demo-names.ts`, `names-of.ts` | pictures and the names of the tree |

`scripts/check-demo-family.ts` prints impossible facts in the tables (`tests/support/demo-family-check/`);
`tests/demo-family.test.ts` runs the same check.
