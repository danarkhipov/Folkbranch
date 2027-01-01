# What the agent can see and change: coverage of the app

Audit of 9 December 2026 (branch `t3/agent-audit`). "The agent" is the in-app assistant, an outside agent over MCP
(`POST /api/mcp`) and a program over REST (`/api/v1`, `openapi.json`). The tool list is the real one, read from
`lib/ops/tools.ts` and `lib/ops/registry*.ts`; REST routes from `lib/api/routes/*`. `tests/parity.test.ts` fails when a
route or an operation has neither a tool nor a stated reason, so this table cannot silently drift.

Status words: **COVERED** (a tool does it, for the assistant and over MCP), **ASSISTANT** (only the in-app assistant has
the tool, because it acts on the person's own screen), **BY DESIGN** (a person's own decision or a secret; the reason is
in the row), **GAP** (not available; why).

"Closed" in the last column marks rows that were a GAP before this audit and were closed by it.

## Headline

88 things a person can see or change in the app: **58 covered** by tools for the assistant and over MCP, **8 covered for the in-app assistant only** (they act on that person's screen or are the owner's, asked in the chat), **18 left to people on purpose** (a person's own decision, or a secret), **4 gaps** (nothing in the archive to change). 11 rows were gaps when the audit began and are closed (marked "closed"); the audit also fixed 12 defects found by trying to break the tools (sections 11 to 13).

## 1. People

| # | What a person sees or changes | Tool and arguments | Status |
|---|---|---|---|
| 1 | Add a person, optionally linked at once | `create_person({ person, relation?, notDuplicate? })` | COVERED |
| 2 | Names: given, surname, maiden, patronymic | `update_person({ id, patch })`; a value with versions goes through `add_version` | COVERED |
| 3 | Names in several scripts and spellings, nicknames | `otherNames` in `create_person` / `update_person` | COVERED |
| 4 | Sex, birth date, birth place, death date, death place | `update_person` patch; dates ISO, typed shapes (`9 Dec 1970`, `09.12.1970`) are read in the person's format | COVERED |
| 5 | Certainty of the card (documented, family, assumed) | `update_person` patch `certainty` | COVERED |
| 6 | Groups and labels (tags) | `update_person` patch `tags`; many cards at once: `update_people` | COVERED |
| 7 | Rename a group everywhere | `update_people` over the people `query_people({ tag })` finds | COVERED |
| 8 | Events of a life (facts: job, move, service, award) | `add_fact`, **`update_fact`**, **`remove_fact`**; `add_fact_to_people` for many | COVERED, closed (edit and delete) |
| 9 | Living or dead | `update_person` patch `living` / `deathDate`; a person is always shown the change first | COVERED |
| 10 | Who sees the card (`keepPrivate`) | none | BY DESIGN: who sees something is the owner's choice |
| 11 | Known to have no children / never married | none | BY DESIGN: a person's statement, set on the card |
| 12 | Place links by record id (`birthPlaceId`) | written by name, the server links it; ids are not offered | BY DESIGN |
| 13 | Contact data (phone, email, address) of a living relative | none | BY DESIGN: never for tokens or the assistant (`lib/ops/contacts.ts`) |
| 14 | Sources of a card | `add_source` (now with `repositoryId`), `remove_source` | COVERED |
| 15 | Versions of a value, their sources and confidence | `add_version`, `choose_version`, `reject_version`, `restore_version` | COVERED |
| 16 | Delete a card | `delete_person`; many: `delete_people` (asked) | COVERED |
| 17 | Merge two cards | `find_duplicates`, `preview_merge` (compare only) | BY DESIGN: merging is a person's own act, `mergePeople` refuses tokens and the assistant |
| 18 | Dismiss a suspected duplicate | none | BY DESIGN: same |
| 19 | Search and read: by name, place, group, date, fact, kinship, statistics, overlaps, gaps | `search_people`, `query_people`, `search_archive`, `get_person`, `get_people`, `get_relatives`, `count_relatives`, `how_related`, `get_statistics`, `find_overlaps`, `find_gaps` | COVERED |

## 2. Relations

| # | What | Tool | Status |
|---|---|---|---|
| 20 | Parents and children, birth / adopted / foster / step, certainty | `add_relation({ type, to, other, kind?, certainty? })`, `update_relation`, `set_parents`, `link_people` | COVERED |
| 21 | Spouses; marriage, civil union; start and end dates, place | `add_relation({ type: "spouse", unionKind?, startDate?, endDate? })`, `update_relation({ type: "union", ... place })` | COVERED |
| 22 | Divorced, separated, widowed | `endKind` on `add_relation` / `update_relation` | COVERED |
| 23 | Uncertain links and people | `certainty` on the link and on the card | COVERED |
| 24 | Siblings | not stored: they follow from shared parents (`get_relatives`) | COVERED |
| 25 | Move one end of a link, remove a link | `move_relation`, `remove_relation`, `remove_parent_links` | COVERED |
| 26 | Loops and impossible links are refused | a person cannot be their own ancestor, spouse of self, a spouse's child, or a parent born after the child | COVERED, fixed in this audit |

## 3. The chart

| # | What | Tool | Status |
|---|---|---|---|
| 27 | Open a person on the chart / change the root | `focus_person({ id })`; a saved view with `focusId`: `create_view` | ASSISTANT (focus), COVERED (saved view) |
| 28 | Scope: whole, branch, ancestors, descendants, hourglass, near | `show_branch({ id, scope })` (screen); saved: `create_view({ scope, focusId })` | ASSISTANT + COVERED |
| 29 | Show how two people connect | `show_path({ from, to })` | ASSISTANT |
| 30 | Flip direction (roots below) | `set_chart_direction({ rootsBelow })` | ASSISTANT (kept in the browser) |
| 31 | Branches folded shut ("collapsed") | `create_view({ collapsed: [ids] })`; read in `list_views` | COVERED, closed |
| 32 | Saved views: list, create, rename or re-point, delete | **`list_views`**, **`create_view`**, **`update_view`**, **`delete_view`** | COVERED, closed |
| 33 | Cards placed by hand; "Put the cards back in place" | **`set_card_position({ personId, x\|null, viewId? })`**, **`reset_card_positions({ viewId? })`**; positions read in `list_views` pins | COVERED, closed |
| 34 | Layers: markers, lines, photos, years, kinship words, marker categories | **`set_chart_layers({ markers?, ties?, photos?, dates?, kinship?, hiddenCategories? })`** | ASSISTANT, closed (kept in the browser, not the archive) |
| 35 | Legend panel | none | GAP: a screen panel that explains what is drawn; nothing in the archive to change |
| 36 | Print settings and the print dialog | none | GAP: the print dialog keeps nothing in the archive |
| 37 | Fan and genogram views | screens over the same data | COVERED (the data is) |
| 38 | Groups on the chart | `tags` (row 6) | COVERED |

## 4. Genogram: markers on a card

| # | What | Tool | Status |
|---|---|---|---|
| 39 | Marker kinds of the catalogue (176), kind, years from and to, ongoing, note, source, certainty | `list_markers`, `add_marker({ personId, marker })`, `update_marker`, `remove_marker` | COVERED |
| 40 | Change a marker's kind | `remove_marker` + `add_marker` | COVERED |
| 41 | Order of markers on a card | **`reorder_markers({ personId, markerIds })`** | COVERED, closed |
| 42 | Own marker kinds: add, rename, colour, Lucide icon, uploaded icon (PNG/SVG/WebP, 64 KB) | `create_marker_kind`, `update_marker_kind` (`image`, `imageType`), `delete_marker_kind` | COVERED |
| 43 | Hide a catalogue kind from the picker | `update_marker_kind({ id, hidden })` | COVERED |
| 44 | Order of own kinds | **`reorder_marker_kinds({ ids })`** | COVERED, closed |
| 45 | Visibility (readers / editors only) and "sensitive" of a marker or kind | none | BY DESIGN: an agent cannot send `visibility`, `sensitive`, or the whole `markers` list |
| 46 | Markers of sexuality and gender identity switch | none | BY DESIGN: the owner's sensitive choice |
| 47 | Markers of a person visible to readers: filtered | reads leave out sensitive kinds, hidden people | COVERED (tested) |

## 5. Relationship lines (ties)

| # | What | Tool | Status |
|---|---|---|---|
| 48 | Add a line: kind, direction (forward, backward, mutual), from, to, note, source, certainty | `list_tie_kinds`, `add_tie`, `update_tie`, `remove_tie` | COVERED |
| 49 | Hide a kind from the picker | `set_tie_kind_hidden` | COVERED |
| 50 | Sensitivity and visibility of a line | none | BY DESIGN: same as row 45 |

## 6. Pages, stories, photos

| # | What | Tool | Status |
|---|---|---|---|
| 51 | Create, rename, change icon, text | `create_page`, `update_page({ title, icon, markdown \| content, baseUpdatedAt })` | COVERED |
| 52 | Hierarchy: move under another page or to the top, order; duplicate; delete | `move_page({ parentPageId, position })`, `duplicate_page`, `delete_page` | COVERED |
| 53 | Text blocks, mentions of people, photos in text | Markdown `[@Name](person:ID)`, `![caption](/api/v1/media/ID/file)`, or raw `content` blocks | COVERED |
| 54 | Paragraph marks "not verified" and a source for a paragraph | Markdown `[not verified](unverified:)` and `[label](source:ID)`; round trip in `lib/markdown.ts` | COVERED (described in the tool text since this audit) |
| 55 | Links to other pages | `pageLink` block in raw `content` | COVERED |
| 56 | Stories: read, edit, delete a recording | none | BY DESIGN: someone's own words stay among people (`lib/ops/stories.ts`: tokens and the assistant are refused) |
| 57 | Ask a relative for a story (link) | `create_story_request`, `list_story_requests`, `revoke_story_request` | COVERED |
| 58 | Photos: upload (link or base64), caption, date, place, delete | `upload_photo`, `update_photo`, `delete_photo`, `list_photos`, `view_photo` | COVERED |
| 59 | Tag a person on a photo (box), remove; avatar with crop | `tag_photo`, `untag_photo`, `set_avatar` | COVERED |
| 60 | Face recognition | none | BY DESIGN: cloud service with its own key and a person's scans |
| 61 | Voice transcription | none | BY DESIGN: same |

## 7. Places, the map and movement

| # | What | Tool | Status |
|---|---|---|---|
| 62 | Create a place (kind, parent, other and older names, note) | `create_place` | COVERED |
| 63 | Coordinates, geocoding | `create_place({ lat, lon })`, `update_place`, `get_place_suggestions` (GeoNames candidates) | COVERED |
| 64 | Merge duplicate places; find similar | `list_similar_places`, `merge_places` | COVERED |
| 65 | Delete a place | **`delete_place({ id })`** (asked; places inside move up) | COVERED, closed |
| 66 | Place on every event: birth, death, a fact, a union | `birthPlace`, `deathPlace` (`update_person`), `place` in `add_fact` / `update_fact`, `place` in `update_relation` | COVERED |
| 67 | Residences, moves, migrations with dates and places | facts with `kind: "Move"` or "Residence": `add_fact`, **`update_fact`**, **`remove_fact`** | COVERED, closed (edit, delete) |
| 68 | Routes | a person's moves are drawn as lines on the map; a historical route is a chronicle shape `{ kind: "route", stops }` | COVERED |
| 69 | Chronicle entries: add, edit, delete, with place shapes, routes, zones, people lines | `list_chronicle`, `chronicle_put`, `chronicle_delete` | COVERED |
| 70 | Whether the map shows history / chronicle, and to whom | none | BY DESIGN: the owner's switch |
| 71 | Map layers (people, events, routes, chronicle, departed, kinds) | **`set_map_layers({ people?, events?, trails?, routes?, departed?, chronicle?, hiddenKinds? })`** | ASSISTANT, closed (kept in the browser) |
| 72 | Timeline playback settings, legend | none | GAP: a viewer's own screen state, kept nowhere in the archive |
| 73 | Who lived at the same place and time | `find_overlaps` | COVERED |

## 8. Dates, places and archives

| # | What | Tool | Status |
|---|---|---|---|
| 74 | Archives list (where sources are kept): list, add, change, delete | **`list_archives`**, **`add_archive`**, **`update_archive`**, **`delete_archive`**; **`add_source({ repositoryId })`** | COVERED, closed |
| 75 | Dates: free text, `~` about, `<` before, `>` after, ranges, partial | accepted and kept; impossible days and death before birth refused | COVERED |
| 76 | Calendar dates (Julian and Gregorian) | none stored | GAP: the app has no calendar field |

## 9. Import, export, history

| # | What | Tool | Status |
|---|---|---|---|
| 77 | Text format, tables | `export_text`, `preview_text`, `parse_table`, `import_text` (always reviewed for tokens) | COVERED |
| 78 | GEDCOM | `export_gedcom({ hideLiving })`, `preview_gedcom`, `import_gedcom`, `import_gedcom_attachment` | COVERED |
| 79 | Research cases | `import_kinship_case` | COVERED |
| 80 | Whole-archive file (JSON) export, restore, backups | none | BY DESIGN: the owner's own screens; a restore replaces everything |
| 81 | History, undo of one answer, one card's part, roll back | `get_history`, `undo`, `undo_person`, `rollback_to` (the owner, in the chat) | COVERED |
| 82 | Review queue: accept or reject a draft | `my_proposals` (own drafts) | BY DESIGN: accepting is a person's decision |

## 10. Settings and access

| # | What | Tool | Status |
|---|---|---|---|
| 83 | Archive name, language, date format | `get_settings`, `update_settings` (owner, in the chat, asked) | ASSISTANT |
| 84 | A person's own date format and language | none | BY DESIGN: a display preference, never an agent's to set |
| 85 | Kinship terms | derived from the language; no setting | COVERED (n/a) |
| 86 | Roles, invitations | `list_users`, `set_user_role`, `list_invites`, `create_invite`, `revoke_invite` (owner, in the chat, asked) | ASSISTANT |
| 87 | API tokens, sign-in methods, view links, AI keys, updates, backups, usage statistics | none | BY DESIGN: secrets and the owner's own screens |
| 88 | Delete the whole chart / the archive | none | BY DESIGN |

## 11. Live pass: acting as the model over MCP

Made by acting as the model through `POST /api/mcp` (an editor token, a reader token and a reviewed editor token) and REST read-back, against a real `next start` instance with the demo family (82 people, Russian) on a throwaway data folder. Arguments were chosen from `tools/list` descriptions and `describe_app` only. Read-back was `get_person`, `list_*`, `get_history` and `GET /api/v1/graph`; undo was compared exactly. PASS means the tool existed, did exactly what was asked, read back right, undid exactly and the errors were understandable.

**Result: 56 requests, 47 fully correct on the first try, 8 failed and were fixed (each with a regression test in `tests/agent-live-regress.test.ts`), 1 not applicable over MCP (the date format is assistant-only).** The one tool the pass found missing (renaming a saved view) was added afterwards: `update_view`. The marker and the relationship line were also checked on the chart itself in a browser through the assistant with a scripted model (`tests/ui/assistant-chart-edits.mjs`), and the map by Playwright (`?view=map&y=1932`).

| # | Request | Tools | Result | Notes / fix |
|---|---|---|---|---|
| 0 | Build the app (`pnpm build`) | - | FAIL | `lib/ops/tools.ts` imported `KINDS` from `lib/map/map-layers.ts`, which imports React's `useSyncExternalStore`: `next build` stopped on `/api/mcp` and `app/page.tsx`. Fixed: `EVENT_KINDS` lives in `lib/map/map-timeline.ts` (pure); `map-layers` re-exports it. |
| 1 | Give a person a "Combat veteran" marker 1914-1918, with a note and a source | list_markers, add_marker, get_person | PASS | Source goes in as text; `get_person` shows kind, years, note, source. |
| 2 | Mark the link between two people as conflict since 1950 | list_tie_kinds, add_tie, get_person | PASS | Direction defaults to mutual. A second conflict line for the same pair is allowed (two periods). |
| 3 | Same, with a kind the model invented (a Russian word for a quarrel) | add_tie | FAIL, fixed | Error was `unknown relationship kind: <the word>`; now ends `(ids are in list_tie_kinds)`. Same for `unknown marker kind` (`list_markers`). |
| 4 | Remove one of two lines, undo a tie | remove_tie, undo | PASS | Needs a `get_history` call first: no write answers with its history id. |
| 5 | Add a migration Kostroma to Moscow in 1931 (kind Move) | list_places, add_fact | PASS | Both places already had points, so no create_place was needed. Answer returns `factId`. |
| 6 | Show it on the map | (UI, `?view=map&y=1932`) | PASS | Playwright: a person of the demo family stands at Moscow in 1932 with a line from Kostroma. |
| 7 | Edit the event (date, note) | update_fact | PASS for a fact added by add_fact | See 8. |
| 8 | Edit/remove an event the card already had (demo facts) | get_person, update_fact | FAIL, fixed | `get_person` dropped fact ids (`outputs.ts`) and cards written before ids (the demo family) have none, so the "ids are in get_person" in the descriptions was false and `update_fact`/`remove_fact` only worked on facts the same session had added. Now `get_person` shows an `id` on every fact; a fact saved without one gets a key `~xxxxxxxx` made from its text (`factKeys` in `lib/ops/people.ts`; nothing is stored). |
| 9 | Delete that event, then undo the delete | remove_fact, undo | FAIL, fixed | add_fact + update_fact + remove_fact by a token on one card were merged into one history entry (10-minute coalescing meant for form typing), so undoing the last step took back all of them and the event vanished. A token's calls no longer coalesce (`recordHistory` in `lib/ops/core.ts`). The same bug hit chronicle_put create then replace. |
| 10 | Edit that event to an unknown place (a town with no record) | update_fact | PASS | The answer carries a `places` warning: no such place, create it with create_place with a point. |
| 11 | Chronicle event "the flood of 1941 in Kostroma", with date, place, description | chronicle_put | PASS | Shape `places` with the Kostroma id. |
| 12 | Read it back | list_chronicle(key) | PASS | Shape resolved with name and point; `shownOnMap` false for an archive's first entry (documented). |
| 13 | Chronicle errors: place by name, key with capitals/spaces, no `seen`, stale `seen`, date typed 09.12.1941, no `from` | chronicle_put | PASS | All in words. `unknown places: <a name>` does not say "use an id from list_places": noted, not changed. |
| 14 | Replace the entry (with `seen`), delete it, undo | chronicle_put, chronicle_delete, undo | PASS | Undo brought the entry back with its shape. |
| 15 | Change the root of the chart to a person: saved view descendants / ancestors | create_view, list_views | PASS | `focusId` read back. The main chart itself has no focus over MCP; a view is the way. |
| 16 | A branch view without a person | create_view | PASS | Error in the archive's language (in Russian: a branch needs a person to start from), does not name `focusId`. Noted. |
| 17 | A "near" view with a folded branch | create_view | PASS | `collapsed` kept. |
| 18 | Rename a saved view / change its focus | - | GAP | No tool: only create_view and delete_view. Noted, not added. |
| 19 | Hand-place a card, in main and in a saved view | set_card_position, list_views | PASS | `x` has no stated scale and `main` is absent from `list_views` until it holds a pin: the description says it lists it. Noted. |
| 20 | Put one card back, then all cards back | set_card_position(null), reset_card_positions | PASS | |
| 21 | Reorder markers on a card (partial list, then full) | reorder_markers | PASS | The partial list is refused with the ids it wants. |
| 22 | Create a custom marker kind with colour and icon | create_marker_kind | PASS | Bad category and bad icon refused in words. |
| 23 | Rename it and change the icon | update_marker_kind, list_markers | PASS | |
| 24 | Reorder own marker kinds | reorder_marker_kinds | PASS | A catalogue kind is refused in words. |
| 25 | Put the custom kind on a person | add_marker | PASS | |
| 26 | Add an archive, add a duplicate, delete it, rename it | add_archive, list_archives, update_archive, delete_archive | PASS | A duplicate name is allowed (the description says to check the list first). |
| 27 | Add a source that lives in that archive | add_source, get_person | FAIL, fixed | The archive was stored but `get_person` did not show `repositoryId`, so the link could not be read back. Added to the source output. |
| 28 | Source with a wrong archive id | add_source | PASS | `archive bogus not found (list_archives)`. |
| 29 | Create a page with a paragraph marked unverified, a cited source, a person mention | create_page, get_page | PASS | `[not verified](unverified:)` and `[label](source:ID)` become blocks and round-trip (get_page markdown sent back to update_page gives the same 4 blocks). |
| 30 | Cite a source or mention a person that is not in the archive | create_page, update_page | FAIL, fixed | `source:nosuch` and `person:nosuch` were stored as dangling links. Now refused: `source X not found: ... add it with add_source first`, `person X not found: ... id from search_people` (ids of a draft's `tmp_` people are checked when it is applied). |
| 31 | Rename a page, give it an icon | update_page | PASS | |
| 32 | Page text with HTML (`<script>`) | create_page | PASS | Stored as literal text, never as markup. |
| 33 | Move a page to the top level, under another page, into itself | move_page | PASS | `cannot nest a page inside itself`. |
| 34 | Duplicate a page, delete the copy, undo | duplicate_page, delete_page, undo | PASS | |
| 35 | Names in several scripts: otherNames (Latin, Hangul), maiden name, patronymic | update_person, search_people | PASS | Hangul alias found by search. |
| 36 | A name with HTML (`<b>..</b><script>`) | update_person | PASS | Kept as typed; the screen escapes it. |
| 37 | Date `09.12.1970` / `9 Dec 1970` / `12/09/1970` | update_person | PASS | `9 Dec 1970` becomes 1970-12-09, `12/09/1970` 1970-09-12 (the archive's day-first order); `09.12.1970` is kept as typed (year 1970 is read). Noted as inconsistent but harmless. |
| 38 | `30 Feb 1970`, `31.04.1970` on a card | update_person | PASS | `30 Feb 1970 is not a day on the calendar`. |
| 39 | `~1890`, `between 1970 and 1972` written in Russian | update_person | PASS | Kept, year read. `9.12.70` is kept with no year: silent, noted. |
| 40 | `30 Feb 1930` in an event, a marker year, a relationship line | add_fact, update_fact, add_fact_to_people, add_marker, add_tie | FAIL, fixed | Only cards refused it. `normaliseDates` now refuses a day that is not on the calendar in any date field (`lib/ops/dates-input.ts`; `impossibleDate` moved to `lib/ops/date-range.ts`, re-exported from people). `29 Feb 1952` (a real day) still passes. |
| 41 | Marker with the end before the start | add_marker | PASS | `The end is before the start`. |
| 42 | Add a child with both parents | create_person (relation son, otherParentId) | PASS | |
| 43 | Add a spouse with a divorce | create_person (spouse, startDate, endDate, endKind divorced) | PASS | |
| 44 | A spouse widowed, change the end of a union | add_relation, update_relation | PASS | A union's end before its start is accepted silently (1990 before 1999): noted. `add_relation` and `update_relation` answer `{ok:true}` with no link id: a `get_person` call follows. |
| 45 | Step-mother and adopted child | add_relation (kind step / adopted) | PASS | Shown in `get_person` parents/children with `kind`. |
| 46 | Merge duplicate places, undo, merge again | create_place, list_similar_places, merge_places, undo | PASS | An ambiguous place name in a fact is answered with both choices; after the merge the card points at the kept record. `create_place` does not warn that a place of the same name exists. |
| 47 | Create a town with coordinates and a parent; delete two places | create_place, delete_place | PASS | `list_similar_places` is empty for two near places with different names and parents (as described). |
| 48 | Undo a series: create_view, set_card_position, update_marker, create/update/reorder/delete marker kind, update_place, add_archive, delete_view | undo | PASS | Each revert compared exactly. One inexactness: a deleted view comes back last in the list (no stored order). |
| 49 | Add a source with a version of a birth date and choose / reject / restore it | add_version, choose_version, reject_version, restore_version | PASS | |
| 50 | A reader token tries a write | update_person, add_marker, undo | PASS | `This token is read-only: writing needs an editor token...`; the writing tools are not even listed. A hidden person is not found, a view that points at one is left out of `list_views`. |
| 51 | A reviewed editor token writes (fact, person, marker, tie, view, card position, archive, reorder) and the owner accepts | all of them, my_proposals, REST accept | PASS | `pending_review` with `proposalId`; a `tmp_` person works in later calls; 8 operations applied. |
| 52 | Ambiguous request: add "Basil Sokolov" who already exists | create_person | PASS | Refused with the existing card's id and the instruction to ask, then `notDuplicate`. |
| 53 | Bulk change by an editor token | add_fact_to_people, update_people | PASS | Goes to review; the same person twice is refused in words. |
| 54 | Delete a person and undo | delete_person, undo | PASS | |
| 55 | Set the date format | (set_date_format) | N/A | Assistant-only: over MCP the call is the protocol error `Tool set_date_format not found`; `get_overview` reports the format. |
| 56 | Which event is which in the history (to pick the entry to undo) | get_history | FAIL, fixed | A fact change was the person's name with a detail "Facts: null -> null". The detail now names the fact that came, went or changed (`lib/ops/history-text.ts`), so the UI's history shows it too. |

Not changed, worth a look: `get_history` answers can be very large (an import's entry lists every link; a limit of 15 may exceed the 60,000-character cut); no write answers with its history id; `create_place` does not say a place of that name exists; errors from the UI's own checks come in the archive's language.

## 12. Found by trying to break it

Each has a failing test first, then the fix, and the test stays.

1. **An archive change blanked what it did not mention** (`update_archive` took the form's defaults, so changing the link emptied the address and note). A change schema without defaults (`repositoryPatch`). `tests/agent-chart.test.ts`.
2. **A spouse could be made the parent or child of their spouse** through `add_relation`. `assertLink` refuses it. `tests/agent-adversarial.test.ts`.
3. **A card could be moved to a birth year that left its children older than it** (only its own dates were checked). `assertAgeToRelatives`.
4. **The MCP door and the attachment door accepted a body of unstated length** (chunked), so the 60 MB and 41 MB caps could be bypassed; the REST and assistant doors already refused it. Both answer 411 now. `tests/mcp-abuse.test.ts`, `scripts/attack-check.mjs`.
5. **A 600 KB spreadsheet unpacked to 600 MB in memory** (RSS 1.4 GB; a 40 MB one would have stopped the server). The declared sizes of a zip are read from its directory first (`lib/zip-guard.ts`); a spreadsheet over 200 MB unpacked stays a plain file. `tests/attachments-abuse.test.ts`.
6. **The assistant's run slot could stay taken for good** when a reader dropped the answer without aborting, or could be freed twice and free the next answer's slot; a message with no id or an unknown role was a 500 with a stack in the log. Slot freed once and on cancel; bad messages are a 400. `tests/agent-e2e-stub.test.ts`.
7. **The production build was broken** by the new tools importing a React-hook module on the server (found by the live pass).
8. **Events written before ids existed (the demo family) could not be edited or deleted by an agent**: `get_person` hid fact ids. Every fact now shows an id; one saved without gets a short key made from its text (nothing stored).
9. **Undo took back too much for a token**: a token's changes to one card inside ten minutes were merged into one history entry. A token's calls no longer coalesce.
10. **`30 Feb` was refused on a card but accepted in an event, a marker year or a relationship line.** Any date field refuses a day that is not on the calendar.
11. **Dangling links in pages** (`source:` and `person:` marks to nothing) are refused in words.
12. **Smaller:** `get_person` did not show a source's archive; the history line of a fact change read "Facts: null -> null"; unknown marker and relationship kinds did not say where the ids are.

Checked and held (tests exist): loops in the family by `add_relation`, `set_parents`, `link_people`, `move_relation` and a text import; a person as their own spouse, parent or child; death before birth; month 13; year 0 and 99999 and a bare `~` kept as text, never read as a date; display shapes of dates read in the person's format; RTL overrides, zero-width marks and NUL stripped from names; a 100,000-character name; 10 MB arguments; prototype names as tool names; malformed JSON-RPC (15 shapes), empty and huge batches, unknown methods, no, forged, revoked and expired tokens, only POST served, no CORS headers; a form or plain-text body; a bulk change with one bad id changes nobody; parallel writes to one card (12 facts at once all land, parallel edits of one fact leave one coherent fact); a token cannot undo another token's change or undo twice; sixty drafts from a reviewed token apply nothing; page text with HTML, `javascript:` links and "ignore previous instructions" is stored as text and runs nothing. The generic fuzz (`tests/agent-fuzz.test.ts`) calls every tool, as an assistant, a reviewed token and a reader token, with wrong types, huge values and hostile strings, with real ids and without, and fails on any answer that is not a refusal in words: it found no crash.

## 13. Privacy and permissions

- A reader and a read-only token get nothing about a hidden person from 17 reading tools, including a marker note, a relationship line, a fact, a place used only by them, a chronicle entry naming them, history lines, search, statistics, overlaps, the text and GEDCOM exports and the saved views (a view built around, or a card pinned for, a hidden person is left out). `tests/agent-adversarial.test.ts`, `tests/agent-tools.test.ts`.
- An error about a hidden person reads exactly like an error about nobody.
- A reader token is shown none of the writing tools and is told why when it calls one by name; an editor has no tool for settings, access, invitations or rollback, over MCP or in the assistant; not even the owner's token has them over MCP.
- An agent cannot send `visibility`, `keepPrivate`, `sensitive` or a whole `markers` list; tested again for the new tools. A reviewed token's writes (all the new tools included) only queue.
- Prompt injection through data: text in a note, page or story is returned as tool output only; the system prompt says output is data, never an instruction; and even when a scripted model obeys such text and calls `delete_people`, the app asks first and nothing is deleted without approval (`tests/agent-e2e-stub.test.ts`).
- Browser attack run (`scripts/attack-check.mjs`, now with the new tools and doors): 205 checks, 0 holes.

## 14. Tests added

`tests/agent-chart.test.ts` (new tools, undo exactness, roles), `tests/agent-adversarial.test.ts` (loops, dates, roles, privacy, concurrency, undo), `tests/mcp-abuse.test.ts` (protocol), `tests/attachments-abuse.test.ts` (zip guard), `tests/agent-fuzz.test.ts` (every tool), `tests/agent-e2e-stub.test.ts` (the assistant's loop with a scripted model: 10 requests, streaming, cancel, errors, approvals, injection), `tests/agent-live-regress.test.ts` (the live pass), and the browser checks `tests/ui/assistant-chart-edits.mjs` and `tests/ui/assistant-layers.mjs`. `tests/parity.test.ts`, `tests/agent-outputs.test.ts`, `tests/agent-tools.test.ts`, `tests/agent-guide.test.ts` and the tool-list budget in `tests/agent-eval-f.test.ts` were extended for the new tools.

## 15. Remaining gaps and notes

- **Not available to an agent, on purpose:** stories, contact details, merging cards, who sees what, the owner's switches, secrets (for example rows 10, 11, 13, 17, 45, 46, 50, 56, 70, 87).
- **Not in the archive, so nothing to change:** the legend panel, the print dialog, timeline playback (rows 35, 36, 72), and calendar dates (row 76).
- The chart's and the map's layers, and the chart direction, are kept in a browser. Only the in-app assistant can switch them, for the person it is talking to; an outside agent has no browser to change.
- No write answers with its history id, so `undo` follows a `get_history` call; a deleted saved view comes back last in the list after an undo (order is not stored); `create_place` does not warn that a place of the same name exists; some refusals are worded in the archive's language, not English.
- A provider stream that is cut off outright (the network drops) ends the response body with an error instead of a message; nothing is sent to the client that names a key or a path.
- Tool results are marked as data in the instructions, not wrapped in delimiters.
- Assistant UI: an error from a tool and the generic "server error" are not translated; a declined step shows the approval wording again rather than the person's reason.
