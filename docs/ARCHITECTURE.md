# Architecture

The principle: as simple and cheap as possible. One container, one data folder, no required outside services.

## Overview

```
Docker container (Next.js: app + API + MCP)
└─ /data  (persistent disk: a Railway volume or a folder on a server)
   ├─ family.db   SQLite: people, links, pages, photo tags, users
   └─ media/      original photos and smaller copies
```

Backing up and moving means copying one folder.

## Stack

| Job | Choice | Why |
|---|---|---|
| App | Next.js (App Router), TypeScript | The interface and API in one service |
| Interface | Tailwind, shadcn/ui | Clean components, Cmd+K |
| Chart | `@dagrejs/dagre` + our own rendering (HTML cards, SVG lines, `d3-zoom`) | The whole family at once: `dagre` decides generations and the first order, and we compute positions and right-angled lines. Coordinates are not stored. See "Why not family-chart" |
| Pages | BlockNote (core only) | A block editor on top of Tiptap |
| Sign-in | Better Auth | Invitations first, then Google, Yandex ID, VK ID, Telegram or a code by email; roles; its tables live in the same SQLite |
| Database | SQLite in WAL mode, Drizzle ORM | No separate server. Search is our own engine over the graph in memory (`lib/search/engine.ts`), and MiniSearch for the assistant's archive search (`lib/ops/search.ts`); no SQLite full-text index |
| Photos | `sharp` on the server, `react-easy-crop` for avatars, ONNX Runtime Web in a Web Worker for faces (YuNet, YOLO and SFace models), `yet-another-react-lightbox` | Smaller copies, cropping, face hints, viewing |
| Browser data | TanStack Query | Edits show at once; other open pages refresh as the live channel names what changed |
| AI | the official MCP TypeScript SDK | The built-in MCP server |

Check the license of any new dependency first. BlockNote's extra packages (AI, PDF and Word export) are under GPL or a paid license: do not use them.

## Why it is built this way

- **SQLite, not Postgres.** A family has few users and little data. WAL mode easily handles several people editing at once. One file makes backups and open-source installs simple.
- **Photos next to the database, not inside.** Inside SQLite the database quickly grows to gigabytes and backups get heavy. The database stores only a path.
- **No separate graph database.** The graph is link tables, and kinship is computed by walking them in code.
- **No real-time text merging.** Edits rarely overlap; conflicts are caught field by field, and everything is in history.
- **No Supabase.** A free project sleeps after a week without visits, the paid plan costs $25 a month, and it adds a second provider and RLS rules.
- **No React Flow or elkjs.** A free canvas would force us to store coordinates, and elkjs is under EPL.
- **Why not family-chart.** A prototype on 4 November 2026 showed that the library builds a view around one person only. From one person in the demo family it showed 13 of 27 people: no uncles, aunts or cousins. So "show everyone" and highlighting cousins were impossible. `dagre` shows the same 27 people at once and lays out 1000 people in 87 ms.

## The operations layer

All writes are described once in `lib/ops/registry.ts`: input, review text, how to apply. The app, REST and MCP call `dispatch()`. For a token a write goes to a draft, for a person it applies at once. A token writes only through an operation: any other route that changes data is closed to it.

**Who may do what** is one table, `lib/access/policy.ts`: for each action the lowest role, the doors it is open to (signed in, a link for viewing, a token, the assistant, a story link) and one word for its risk. `decide(viewer, action)` answers allow, review, ask or deny. Every route names its action (`access`; a route without one does not compile) and `admit()` asks at the entry of `/api/v1`; the separate handlers under `app/api` ask through `enter()`; operations ask again with `requireAccess`; the tools offered to an agent, the assistant's questions, the review queue and the buttons on the screens come from the same table. [ACCESS.md](ACCESS.md) is printed from it by `pnpm access:doc`. The table does not say who is hidden inside an answer (`lib/ops/privacy.ts` and its neighbours) or what depends on a row, such as the last owner. `tests/access-matrix.test.ts` asks every route, handler and tool as every kind of viewer and compares with `tests/access/*.txt`, which are kept apart from the table on purpose.

Every operation is also a tool for the assistant and MCP (`lib/ops/tools.ts`), unless `tests/parity.test.ts` names the reason. That test also fails when an operation has no label or answer type, and when an operation's input can say who sees something (`visibility`, `keepPrivate`, `sensitive`) without refusing it from an agent: REST passes the whole input, so the guard is in `prepare`, not only in the narrower schema a model is shown. The checklist for a new feature is in `docs/FOR_AGENTS.md`.

## Data model

```
persons       name, maiden name, sex, birth and death (date as text + year for sorting),
              places, living, avatar_media_id, certainty; facts, sources, versions and
              genogram markers as JSON lists
marker_kinds  the archive's own genogram marker kinds (with an optional picture), and the
              catalogue kinds it hides (a hidden tie kind is a row with id tie:<id>, scope tie)
ties          a relationship line between two people: kind, direction (forward or mutual),
              note, years, source, certainty, who sees it
parent_child  parent → child; kind: birth / adopted / step; assumed or not
unions        spouses; kind: marriage / civil; start and end dates
pages         person_id, parent_page_id, title, icon, order, content (BlockNote JSON)
media         file, size, caption, date, place, who uploaded
media_tags    photo ↔ person + frame (x, y, w, h as fractions)
history       who, when, what changed (before/after by row); for undo
invites       hash of a one-time link, name, role, card, expiry
settings      key/value pairs: family name, language, switches
api_tokens    agent tokens: hash, role, whether review is needed, revocation
proposals     drafts of edits from tokens: operations and the review result
places        a place: kind, parent place, other names with years, point on the map
repositories  an archive or library a source can point to: name, address, site
contacts      a living person's phone, email and address (editors only)
views         a saved part of the chart: scope, focus person, pinned card positions
chronicle     what was going on around the family (events and zones), written by its agents
share_links   viewing links: hash of the token, view, optional password, expiry, revocation
stories       title, text, teller, date, audio (a `media` row), whether kept private
story_people  who a story is about
story_requests  a link asking a relative to tell a story: hash, teller, question, expiry
user, session, account, verification — Better Auth tables
```

"Son", "daughter", "father" and "mother" are **not stored**. They are computed from `parent_child` and sex, so they cannot contradict each other.

Dates are inexact: "~1876", "1883 or 1886". So a date is stored as text, with a year beside it for sorting.

## Deployment

1. **Your own computer or server.** `install.sh` writes settings and starts the ready image from `docker-compose.yml`.
2. **Railway.** One service with one volume, built from the `Dockerfile`.
3. **First run.** The first person becomes the owner and chooses the language (English or Russian) and the family name.

All settings are environment variables (see `.env.example`). Optional ones: Google and Yandex OAuth, `SETUP_TOKEN` (protects an empty instance), `RECOVERY_TOKEN` (gets the owner back in), `OWNER_EMAIL` (the owner's address, so Google opens their account with no link). Email and S3 are not connected.

## Railway notes

- With a volume only one copy of the app can run, and the site is unavailable for a few seconds during an update. For a family this does not matter.
- Outgoing SMTP is closed on the Free and Hobby plans. That is why the basic sign-in uses invitation links and no email.

## Risks

1. **Inexact dates and disputed kinship.** Text dates and a certainty mark on facts and links.
2. **Privacy.** Living people are hidden from readers, photos need a sign-in, the site is closed to search engines, registration is closed.
3. **Signing in for relatives.** Older people find a link easier than a password. Google is not available to everyone, so Yandex ID is supported too.
4. **Data loss.** An automatic copy of the database before each migration, plus a full archive export.
5. **Our own layout.** Marriages across generations and between relatives produce long lines: the chart stays correct but less tidy.
6. **The face models.** When you press the download button, the browser fetches the ONNX Runtime files from unpkg or jsDelivr and the face models from Hugging Face (or its mirror), and checks each model's SHA-256 (`lib/smart/models.ts`). The photos themselves go nowhere: faces are found and compared on the device (`lib/smart/face-worker.ts`), unless the owner connects a cloud face service. Without a network and before the download, only manual tagging works.

## Several people at once

One process and synchronous SQLite: writes go strictly in turn and transactions do not overlap. So the thing to protect against is not database corruption but losing edits.

- **A field.** The editor sends `seen`: what it saw. If the value has since changed to something else, the server answers 409 and overwrites nothing (`lib/ops/merge.ts`). Without `seen`, the last write wins.
- **Lists (facts, sources, tags, versions).** These merge: what both added stays, and what one removed does not come back.
- **Page text.** Compared by version (`baseUpdatedAt`).
- **The assistant.** It reads the archive as of its answer (`actor.since`). If a person changed the card later, the write is refused, and the assistant rereads and decides again. At most four answers run at once, one per person.
- **Live updates.** `/api/events` (SSE) reports only the kind of a change (people, photos, places and so on: never ids or names) and who is present. The page fetches the data itself, with its own permissions, so a reader learns nothing extra. `lib/live-kinds.ts` is the one table of what each kind refreshes: `mutate` names the kind from the tables it wrote, a write that goes past it calls `announceChange` with its own, and `tests/live-kinds.test.ts` fails for a query key or a write that is missing. A hidden tab closes the channel. This assumes one process: several replicas would need a shared bus.
- **Reading.** The graph is parsed once per change and shared by everyone (`getGraph`; it must not be changed, and tests freeze it). An unchanged graph is answered with 304.

## The chart on the page

The page holds only what is visible, plus about 0.4 of a screen on each side (`lib/graph/visible.ts`). During an animated move both places are on the page: from and to. The `+` buttons appear only on the card under the pointer or in focus. Below scale 0.25, labels and click zones on lines are hidden: they cannot be read and cost a lot to draw. Keyboard: Tab goes through visible cards and moves the chart, and search finds everyone else.

`components/graph-canvas.tsx` only puts the parts together:

- `chart-view.ts`: pan, zoom, what to keep on the page;
- `chart-paper.tsx`: the dotted paper, moved by the chart's own transform (`lib/graph/paper.ts`: its levels);
- `chart-light.ts`: highlighting relatives, paths and groups;
- `chart-links.ts`: dragging a link;
- `chart-selection.ts`: selecting and deleting a line.

Rarely used panels (settings, import, photos, history, kinship, assistant edits) load on first opening.

## What the live channel survives

- The server sends a `ping` every 25 seconds. A page that hears nothing for 70 seconds reopens the channel, so it survives a sleeping laptop and a network change.
- The browser treats an error response, such as a 502 during a deploy, as final, so `use-live` reconnects by itself with a growing, randomized pause.
- Presence goes out at most every 200 ms and is computed once per user, so all pages return at once after a restart.
- A page that stopped reading and piled up 100 messages is disconnected by the server. Pages over the limit of 300 get a 503.

## How the chart is laid out

The layered method (Sugiyama): generations, order within a row, horizontal position, lines. A couple or a chain of marriages stands as one block.

- `lib/graph/family-layout/` puts it all together (entry `lib/graph/layout.ts`; its README lists the stages). Dagre decides only who is in which generation and gives the first order.
- `lib/graph/order.ts` looks for the order with the fewest crossings: sweeps over rows by the average position of relatives, then moving each block to its best place (sifting) and flipping a couple. A line to children across a generation takes its own place in the row between, so it does not run through people.
- `lib/graph/tracks.ts` decides at what height each bus runs in the gap between rows (Eschbach, Günther, Becker, *Orthogonal Hypergraph Drawing*, JGAA 2006). The gap grows if there are many buses.
- Partners stand 178 apart and a label is at most 162 wide, so the line down from their dot never goes under a name.
- The order depends only on the family's shape and is cached: editing a name moves no one sideways.

Quality is measured on the finished geometry in `tests/layout-quality.ts`: crossings, overlaps, lines through cards. Finding an order with no crossings at all is NP-hard in general, so tangled families with marriages between relatives keep some crossings.

## Where things are

- `lib/api/routes/*`: routes by section, `lib/api/router.ts`: route descriptions and OpenAPI.
- `lib/access/policy.ts`: who may do what.
- `lib/content-policy.ts`: what a page may run and reach (Content-Security-Policy); `proxy.ts` gives each page its number.
- `lib/api/body-limit.ts`, `lib/api/rate.ts`: how large and how often a request may be.
- `lib/ops/privacy.ts`: what is hidden from a reader. Every new way out for data goes through it.
- `lib/ops/history-undo.ts`, `REFERENCES`: who refers to whom. A new table that refers to a person or photo is added here, or a test fails.
- `lib/storage.ts`: files on the volume, written only by renaming.
- `lib/graph/metrics.ts`: sizes on the chart, `lib/graph/select.ts`: who belongs to a part of the family.
- `lib/languages.ts`: the one list of languages (code, name, direction, plural rules, name order, status); `lib/i18n.ts`: the interface's words, looked up by i18next. The English text is the key; every language is `locales/<code>.json`, loaded on demand (`lib/i18n-load.ts` in the browser, a file read on the server). See [TRANSLATING.md](TRANSLATING.md).
- `components/settings/*`: settings sections.
- `lib/demo-mode.ts`: the public demo, on only with `FOLKBRANCH_DEMO=1`; see [DEMO.md](DEMO.md).

## Checks

`pnpm check`: types, tests, import cycles. `pnpm check:full`: browser scenarios, text metrics, speed budgets and crash scenarios in throwaway containers with an invented family; no paid models are called. `SOAK=10 pnpm check:full` adds a 10-minute load.

A new word in the interface is wrapped in `t()` with its English text as the key: `pnpm i18n:check` (part of `pnpm check` and CI) fails when a language lacks it. `tests/e2e/english-everywhere.mjs` presses everything as each role and looks for Russian on screens, in system dialogs and in answers. `BUDGET_S=600` makes it a full pass of about half an hour.

## Views

The `views` table holds no facts about the family and is not part of history: only which part to show and where manually placed cards stand. The `main` row keeps positions for the chart with no filter. The filter works in the browser (`components/chart-scope.ts`, `lib/graph/select.ts`) on top of the graph already received, so the server, not the view, decides what a reader sees. A pinned card gets a large weight in `placeInOrder`, and the others make room.

## Printing

The PDF is built in the browser (`lib/print-chart.ts`, loaded only on the button) from the same layout in dense mode, `layoutFamily(g, { print: true })`, not from a screenshot. Lines and text are vector, and fonts from `public/fonts` are embedded as a subset. What a reader cannot see is not in the file, because the browser never received it; the owner's living relatives are hidden by a mask before layout.

`lib/graph/print-plan.ts` computes the scale and sheets. Taping sheets together cuts by generation bands: a vertical cut has to pass between people of every generation in the band, so a band takes as many generations as can be cut without loss. If a sheet is smaller than a card, the plan reports `cutsCard` and the window warns.

## Guests and suggestions

A guest arrives by a viewing link and has no account. `getActor` does not know them, so the live channel, backups, the assistant and MCP answer 401 by themselves. Only `/api/v1` and the `/` page ask about them, and a route lets a guest in only if its action is open to the `guest` door: that means reading, and `tests/share.test.ts` checks the list. Otherwise a guest equals a reader: the same masks, and with a link to a view, people outside the view are removed from the chart and closed in pages and photos. The `/share/<token>` page says nothing about the family and gives nothing away without a press, because messenger previews may read it. The database holds only the token's hash, and the cookie stops working when the link is closed, expires, or its view is deleted.

A reader writes only through `POST proposals/suggest` (`lib/ops/suggest.ts`): fields from a short list and text that becomes a page. Ordinary write routes stay closed. A suggestion goes into the shared `proposals` queue, whose author is now a token or a person. `seen` is taken on the server at the moment of suggesting, so accepting cannot overwrite a later edit: the draft stays with a reason.

## Stories

`stories` and `story_people` are part of history, like pages. A story does not change facts about a person: a fact appears only through a separate action and names the story as its source. A voice recording lives in `media` with `kind = 'audio'` and goes into the archive copy with other files, but it is not in photo lists and can be read only through `stories/:id/audio`, which streams the file and understands `Range`. The file is stored as is, and its type comes from the first bytes, not the name.

A story is hidden from a reader and a guest if anyone among its people or its teller is hidden. A voice without a teller's card and a name without a card are not given to a reader: it may be a living person. Tokens and models get no stories: neither telling nor reading one is open to their doors, so `create_story` is not among the tools. `MAX_AUDIO_MB` limits the space for voices, 5000 by default.

## The person card

A value is never cut, at any length. The editing field is `GrowText`: a textarea over a hidden copy of the text that sets the size. For reading, a value is shown as text through `ReadText`, with clickable addresses. Adding goes through `AddMenu`, not `select`: an action should not look like a field with a value. `decorateBlocks` from `lib/linkify.ts` formats addresses and file names on pages when shown, and this reaches the database only if the page is edited.

`tests/e2e/card.mjs` checks the card on extreme data: five cases, five tabs, five widths, owner and reader. It counts overlaps, overflow, cut text, horizontal scrolling, small targets, raw addresses and lack of room for content. It also checks that editing, saving and hints work. Metrics do not replace looking: a second round of reviewing screenshots found defects at 100% on metrics.

## Genogram markers

A marker is a kind (`lib/genogram-catalogue.ts`, generated from the researched catalogue by `scripts/genogram-catalogue.mjs`, or a row of `marker_kinds`) with an optional note, years, source, certainty and an editor's choice of who sees it. Markers are a list on the person, like facts: they merge field by field (`lib/ops/merge.ts`), are part of history and undo, and are in every archive copy. `marker_kinds` is a tracked table, so the archive's own kinds and hidden catalogue kinds are undone like places; deleting an own kind takes it off every card in the same change.

**Privacy** is decided in one place, `maskedGraph` in `lib/ops/people-read.ts`, with the rules in `lib/genogram.ts` (`shownToReaders`): a reader, a view link and a reader token never receive a sensitive kind (health, addiction, violence, losses of pregnancy, secrets, identity, and every own kind marked so, which new ones are by default), nor a kind sensitive while the person lives (repression, deportation, emigration, faith, a changed name) until the card says they died. An editor may show one marker to readers on purpose, or keep any one back. A masked person carries no markers. Everything that leaves the archive for a reader (the chart, the legend, print, GEDCOM, MCP) is built from that graph. Sexuality and gender identity are not offered at all until the owner turns them on (`genogramIdentity` setting); they are sensitive anyway.

**On the chart** a card shows one badge at the portrait's shoulder (`CardMarks` in `components/graph-parts.tsx`), outside the layout, so geometry does not change with markers. It holds up to three markers and a count; pointing at it, focusing it or tapping it opens a tip that names every marker. Print and the picture draw the same badge (`markPill` in `lib/chart-style.ts`, used by `lib/print-chart.ts` and `lib/chart-image.ts`), with each icon drawn from its own path data (`lib/genogram-paths.ts`). `lib/chart-layers.ts` keeps the viewer's layers (markers, relationship lines and whether only the selected person's, which categories, the legend, photos, years, kinship words) in the browser, as `lib/map/map-layers.ts` does for the map. The legend is built from the markers and lines drawn for the cards in view, and print adds it below the picture or on a last page of the PDF. A file made with the living hidden carries only what a reader would see.

An own kind may carry a picture: PNG, SVG or WebP up to 64 KB, kept as a data URL in `marker_kinds.image` (`lib/marker-image.ts`). It travels with the page and the archive copy, but agents are told only `hasImage`.

## Relationship lines

A tie (`ties` table, `lib/ops/ties.ts`) joins two people with a kind from `lib/genogram-ties-catalogue.ts` (40 kinds in eight groups). Each kind says whether it has a direction: `none` (always both ways), `optional` or `required`. It is stored as `forward` (from the first person to the second) or `mutual`; an input of `backward` is swapped on write. The kind `other` needs a note. A tie is a tracked table, so it is part of history and undo. Deleting a person removes their ties in the same change, and a merge repoints them, drops a tie that would join a card to itself and unites duplicates, with the stricter visibility winning.

**Privacy** follows the markers, in `tieShownToReaders` (`lib/genogram-ties.ts`), called from `maskedGraph`. A reader, view link or reader token never receives a tie when either person is masked, when an editor kept it for editors, or when its kind is sensitive (abuse, neglect, control, cut-off, dependence, a favourite child and more), unless an editor chose `readers` for that tie. A history line does not name a kind a reader cannot see. Import never lets a file open a sensitive kind to readers. A tie of an unknown kind is never shown to readers.

**On the chart** `lib/graph/ties.ts` turns each tie into curves in chart units, used by the screen, print and the picture alike. `lib/tie-edit.ts` holds what the editors need: which way a tie runs seen from one person, the ways a kind allows, and the sample of a line. The editors are the Genogram tab of the card, a dialog with the kind picker, direction and details, and on the chart a link bar on a selected line (kind, turn round, details, remove) and Alt-drag between two people. Ties go out through `add_tie`, `update_tie` and `remove_tie`, REST `ties`, and as `_GENOTIE` in GEDCOM.

The shareable family file does not draw ties yet. Own kinds of tie exist in the data (`marker_kinds` with scope `tie`) but cannot be made yet; see the roadmap.

## The legend

`components/legend-panel.tsx` is the one legend, for the chart and the map, opened by the book button on the right rail (the old "?" popover in the bottom bar is gone). On the chart it has two tabs: **Lines & symbols** (`SYMBOLS` in `lib/legend-symbols.ts`: people, marriage, divorce, adoption, uncertainty, then the relationship lines in view, tips and keys) and **Markers** (by category, with counts). The map has one section and no tabs. Open or closed is kept per view under `folkbranch.legend.open`, the last tab under `folkbranch.legend.tab` (`lib/legend-open.ts`); a chart with markers starts on Markers, one without on Lines & symbols. On screens narrower than 1280 px it folds by itself when a card takes the room, and on a phone opening it puts the card sheet away.

The printed legend uses the same data. `lib/legend-symbols.ts` holds the symbols and `usedSymbols` (only what the page draws); `lib/legend-layout.ts` lays a legend out once as a list of things to draw (`layoutLegend`, `fitLegend`, `buildLegend`), and the dialog's SVG preview (`lib/chart-svg.ts`), the PDF (`lib/print-chart.ts`) and the PNG (`lib/chart-image.ts`) each draw that list. On paper it is a left column of about a fifth of the sheet, text 7 to 9 pt, two columns before it gets smaller, and it is repeated on every sheet of a taped chart; in a picture it is a 236 px column.

## Pages

A person's pages are a tree: `pages.parent_page_id` and `order`, with the logic of moving in `lib/page-tree.ts` (pure, tested without a browser) and `move_page` as the write for drag, the menu's indent and move, and the keyboard. `components/page-tree.tsx` is the tree, `components/page-index.tsx` the index of all pages by tree or by recent change, and `components/person-pages.tsx` chooses the layout from the width. Narrow, the tree is a switcher dropdown with a **+** button. From 720 px (`ROOM_FOR_SIDEBAR`) it is a sidebar with a width the viewer drags. The contents list is read from the page's h1 to h3 headings: beside the page when there is room, in a popover when not. Which pages are folded is kept in the browser.

## Merging cards

`lib/ops/merge-people.ts`. Everything beyond facts and links goes through `Changes`, so undo restores the database exactly: `tests/merge-people.test.ts` checks this on 500 random pairs. The check for whether a merge is possible (`whyNot`) computes kinship as if the cards were already one, and repeats inside the write along with comparing `updatedAt`. Accounts, invitations, views and waiting drafts are not part of history: they follow the person and do not come back after undo. A new table that refers to a person has to go into both `REFERENCES` and `movePeopleLinks`/`moveContent`.

## The family map

The **Map** button in the main bar swaps the chart for `components/map/map-view.tsx` (loaded on first use, kept in the address as `?view=map`, with `&y=` for the year, `&p=` for a person followed and `&line=` for a line of descent). It is computed in the browser from the graph and the places the page already has: no table, operation or route was added, so a reader's map is built from a reader's graph.

**Who appears.** A person stands on the map from their first event that has both a year and a place with coordinates in **Places** (the place on the card is matched by name or old name, as on the Places screen). Before their first such event they stand at its place, after the last at the last, from birth to death; with one end missing, 90 years from the other. Everything that cannot be placed is listed in the "Not on the map" corner with the reason: no place, a place without coordinates, no year, or a fact outside the person's life.

**Privacy.** The map draws only what the page received, and masked people (`hidden`) are skipped whole: no face, name, route or line in the corner list. So readers, reader tokens and view links never see the living or anyone kept private, and a link to a branch shows only that branch. A marriage to a hidden partner is not a stop either, as in `listPlaces` and the life in order. Owners and editors see living relatives on the map, as on the chart. `tests/e2e/map.mjs` checks this as a reader.

**How it is put together.** Pure modules decide, components draw:

- `lib/map/map-timeline.ts`: each person's dated, placed stops (`mapTimeline`), their journeys (`trackLegs`), where they are at a fractional year (`positionAt`), their route (`routeStops`, `routePoints`).
- `lib/map/map-motion.ts`: Web Mercator, a great circle for legs over 800 km and a gentle bow for shorter ones, eased by arc length.
- `lib/map/map-pacing.ts`: how long each year lasts when playing; busy years get time, empty stretches pass quickly. The slider always shows true years.
- `lib/map/map-camera.ts`: when the camera may move: it widens only when someone would leave the safe part of the screen, and closes in only when everyone sits in a small part of it.
- `lib/map/map-layout.ts`: which towns share a stack of faces, and which labels fit without touching.
- `lib/map/map-scrub.ts`: the histogram over the slider, its ticks, previous and next event, the caption, the generation bands' words.
- `lib/map/map-line.ts`: a line of descent: the chain (`descentLine`), the thread it draws (`lineThread`), who carries it at a moment (`bearerAt`).

`components/map/map-clock.ts` is the one story clock: a fractional year held outside React and moved by animation frames. Play, drag, keys and the event buttons all set it, so the same moment always shows the same picture; React redraws only once a year. On the Leaflet map, our own canvases draw the base map (`map-atlas.ts`) and the trails and event rings (`map-trails.ts`); faces are markers made once and only moved (`map-people.ts`). The camera (`map-follow.ts`) never chases a moving person frame by frame; any pan or zoom by hand stops it until **Follow** is pressed.

**A line of descent.** When the person followed is an ancestor of the reader's own card (`me.personId`), or else of the person the tree's view is narrowed to, the chip offers **Line to you** (or "Line → name"), kept in the address as `&line=<ancestor id>`. The chain is the shortest parent → child path; among equally short ones, the one through fewest hidden people, then the one with most people on the map, then the first parent written. It draws one thread: each bearer's own route from their birth until the next in line is born (the handover, numbered on the map; handovers in one town share a mark), then the child's from their birthplace. What a bearer did after handing over is a quiet side branch. Where the archive does not say how the thread got from one place to the next (the parent lived elsewhere at the birth, or a bearer has nothing placed), the join is assumed and drawn dashed; links run only between documented points, and no position is made up. The slider gets a band per generation, and previous / next step through the line's events, a handover reading "1918 · Birth · John Whitlock · Salem".

A hidden person in the chain has no stretch, mark, band, name or line in any list; the numbering still counts them, so a reader can tell a generation is missing but not who. A line is never offered to a hidden end. `tests/e2e/map.mjs` checks both as a reader, including a line asked for by address from a hidden parent.

**The base map** is bundled: `public/atlas/*.json`, about 820 KB, fetched from the app only when the map opens. It is Natural Earth 1:50m v5.1.2, public domain (`public/atlas/LICENSE.txt`), simplified and rounded to 0.01°. `node scripts/build-atlas.mjs` rebuilds it (it needs the network once and runs `npx mapshaper@0.6`). No tile server is used, so the map needs no consent and nothing beyond `'self'` in the Content-Security-Policy, which is unchanged. The same atlas draws the maps in Places and on the person card.

**Points for places that have none** are suggested from a GeoNames extract shipped in `public/gazetteer/` (CC BY 4.0, credited on the Places screen and in `LICENSE.txt`; snapshot date, row count, size and sha256 in `meta.json`). It is cities500 for the whole world: about 237 thousand towns and 660 thousand other names in Latin and Cyrillic letters, 8.5 MB gzipped, stored as text with one town per line. For the Russian Empire's successor states and neighbours the names carry their language and the years an old name was used; elsewhere they are cities500's own, unless the build finds GeoNames' 200 MB `alternateNamesV2.zip` in its cache, which gives language and years everywhere. `node scripts/build-gazetteer.mjs [cache-dir]` rebuilds it (network once). Matching runs on the server (`lib/place-guess.ts`, `lib/ops/place-guesses.ts`): a spelling-blind form of the name levels transliterations, a typo is allowed only when no spelling matched, and candidates are ranked by the region or country written after a comma or in the parent places (abbreviations such as USA, in Latin or Cyrillic letters, included), nearness to the same people's other points, and whether the matched name was in use in the event's years. The extract is read on the first request (about 1.5 s, about 100 MB of heap) and let go after ten idle minutes. No place name is sent anywhere. An editor presses a candidate; the point is saved through the ordinary place write, so it is in the history and can be undone, and the place's note names the GeoNames record. Small villages are often missing from cities500, so "no guess" is common.

**Points in GEDCOM files** travel both ways (`lib/gedcom-read.ts`, `lib/gedcom-write.ts`). Import reads `PLAC` > `MAP` > `LATI`/`LONG` beside events (GEDCOM 5.5.1 and 7, Gramps, MacFamilyTree) and top-level place records: `_PLAC` (RootsMagic, Reunion), `_PLAC_DEFN` (Legacy, Family Historian) and `_LOC` (GEDCOM-L, webtrees). Hemisphere letters, signed decimals and a comma as the decimal mark are all accepted. In the same change as the people, a place record without a point gets the file's, a place with no record gets one, and a point already chosen in the archive is kept. Export writes `MAP` under each place that has a point. Gramps XML and FamilySearch's place authority are not read.

`lib/places.ts` has `lifeStops` for the Places map; the timeline does not reuse it, because it needs what that leaves out: why an event cannot be placed, each visit kept apart, event kinds and the life-span rules.

**Limits.** A date is free text: the first year in it is used, and there are no end dates, so "lived there until" is only implied by the next event. Several places in one year share that year, in the order written, since no month is read. Finished routes are kept on their own canvas and the moving ones are drawn each frame; it was tried on the 27-person demo family, not on thousands. There is no route for the timeline in the API or MCP.
