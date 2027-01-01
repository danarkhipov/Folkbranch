# Saving and syncing: one engine (ADR)

Status: accepted, December 2026. Owner's request: one place that saves changes to the chart, pages and cards; checks errors; survives a lost network; works offline and saves again when the network returns; tested; never loses data; lets several people edit together; uses the best ready-made engine; a simpler architecture.

## Decision

| What | Engine | Where |
| --- | --- | --- |
| Page text (BlockNote) | **Yjs** CRDT through BlockNote's own collaboration (`withCollaboration`, `@blocknote/core/yjs`), **y-indexeddb** for the browser copy, **y-protocols** awareness for cursors and names | `lib/sync/doc-provider.ts`, `components/editor/page-editor.tsx` (`CollabPage`), `components/collaborators.tsx` (browser), `lib/sync-server/doc-store.ts`, `lib/sync-server/page-doc.ts` (server) |
| Cards, relationship lines, relations, chart placements | an **outbox**: every change kept in IndexedDB before it is sent, sent in order with an id, applied once by the server (receipts), field-level merge with last-writer-wins by server order | `lib/sync/engine.ts`, `lib/sync/store.ts`, `lib/sync/index.ts` (browser), `lib/sync-server/push.ts` (server) |
| Transport | plain HTTP: `POST` for changes, Server-Sent Events for what others typed. Same port, same session cookie, same proxy rules as the existing live channel | `lib/api/routes/sync.ts` |
| Retry | one policy for all of it: 1, 2, 4, 8, 15 s then every 30 s, ±20 % jitter, `Retry-After` up to 5 min; at once on `online`, focus, a shown tab, Retry | `lib/sync/retry.ts` (also used by `lib/save-queue.ts`) |
| What the person sees | one indicator: All changes saved / Saving… / Offline: N changes will be saved when you reconnect / Couldn't save: Retry / Resolve conflict; a Recovery section in Settings | `components/sync-status.tsx`, `components/settings/recovery.tsx` |

**The stored page stays BlockNote JSON in `pages.content`.** The Yjs state is a derived cache in new side tables (`page_ydocs`, `page_yupdates`), created by an additive migration (`drizzle/0023_sync_engine.sql`). Every release, export, agent, MCP tool and old client keeps reading and writing the JSON; no data migration, nothing destructive. The REST routes are unchanged and remain the one write path: the sync layer calls the same operations (`dispatch`, `updatePage`, `setPin`), so permissions, history, undo and live events come from the same code.

**Rollback switch:** `FOLKBRANCH_COLLAB=off` turns shared page editing off at once: the editor falls back to the save queue of `docs/EDITOR-SAVE.md` (draft, retries, conflict choice), and the server refuses `sync/doc`. The JSON is the page in both modes, so switching is instant and loses nothing; a log of shared edits not yet written is written at the next start with the switch on, or stays in `page_yupdates`, never deleted.

## Why these, and not the others

Constraints that decided it: a single Node process with SQLite on disk; Docker, Fly, Render and an npm package; behind Caddy; the public demo proxies one port; no outside service; MIT, Apache or BSD licences; Next.js 16 route handlers (no WebSocket upgrade); people's archives from v1.0.0 to v1.9.0 must open unchanged; readers must never receive what is hidden from them.

| Option | Licence | Fits SQLite in one Node process | Needs | Verdict |
| --- | --- | --- | --- | --- |
| **Yjs** + BlockNote collaboration | MIT | yes: a library, state is bytes we store | nothing | **chosen** for text: BlockNote's own binding (cursors, per-user undo via `Y.UndoManager`, schema fix-ups) and the fastest mature CRDT ([crdt-benchmarks](https://github.com/dmonad/crdt-benchmarks): about 20 kB gzipped against about 600 kB for Automerge's wasm) |
| Automerge + automerge-repo | MIT | yes | wasm, its own repo protocol | no BlockNote binding; much larger bundle; slower on large text traces ([KizakiCorp benchmarks](https://github.com/KizakiCorp/crdt-benchmarks)) |
| Hocuspocus (`@hocuspocus/server`, SQLite extension) | MIT | yes, but a WebSocket listener | a second port or a custom server | rejected for now: Next route handlers cannot upgrade, so it needs a second port (Caddy, Docker, Fly, Render and the demo router all to change) or replacing `next start`. Our HTTP+SSE provider is about 250 lines and reuses the proven live channel pattern. The server side keeps the y-websocket message shapes (sync update, awareness update), so moving to Hocuspocus later is a transport swap |
| y-websocket / `@y/websocket-server` | MIT | dev server, "not for production" per its README | WebSocket | same transport problem |
| y-sweet | MIT | no: Rust server, S3 storage | a second service | rejected |
| Liveblocks, Tiptap Cloud | proprietary | hosted | an account | rejected: privacy-first and self-hosted |
| Replicache | Apache 2.0, in maintenance | push/pull endpoints are ours | — | the pattern is what we built (outbox + receipts); the library adds little and is no longer developed |
| Zero, ElectricSQL, PowerSync | Apache / FSL | **need Postgres** (or Mongo/MySQL) | a second database and a sync service | rejected |
| LiveStore | Apache 2.0, beta | event-sourced, its own sync provider | rewrite of all writes as events | rejected: would duplicate the business rules |
| TinyBase, RxDB, Dexie Cloud, PouchDB/CouchDB, Jazz, Evolu | mixed (RxDB's SQLite and Dexie Cloud's server are paid) | their own store or a server | a second store or service | rejected: our tables, history and permission rules are the model; these would be a second copy of the data |
| **Plain outbox** (IndexedDB + receipts + the existing operations) | ours | yes | nothing | **chosen** for structured data: the merge rules already exist (`lib/ops/merge.ts`: lists merge, fields compared with `seen`), so the engine only adds durability, order, idempotency and status |

Sources: BlockNote collaboration docs (https://blocknotejs.org/docs/features/collaboration), BlockNote 0.52 release notes (`withCollaboration` replaced the `collaboration` option), the types of `@blocknote/core/yjs` 0.57 in `node_modules`, Yjs offline docs (https://github.com/yjs/docs/blob/main/getting-started/allowing-offline-editing.md), y-indexeddb issue 31 (growth), y-websocket-server README, Hocuspocus npm, Zero, ElectricSQL and PowerSync docs, crdt-benchmarks.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[Card, chart, ties] -- sync.mutate --> OB[Outbox engine]
    OB <-- kept first --> IDB[(IndexedDB folkbranch-sync:user)]
    ED[BlockNote editor] <--> YD[Y.Doc]
    YD <--> YI[(page copy fb-page:user:page)]
    YD <--> PR[Doc provider]
    OB --> ST[Status store] --> IND[Global indicator]
    PR --> ST
  end
  OB -- POST /api/v1/sync/push --> PUSH[push: receipts, temp ids, LWW]
  PUSH --> OPS[dispatch: the same operations as REST]
  PR -- POST /api/v1/sync/doc/:id --> DS[doc-store]
  DS -- SSE /api/v1/sync/doc/:id --> PR
  DS -- updatePage, one transaction with the cache --> DB[(SQLite: pages.content JSON, page_ydocs, page_yupdates, sync_receipts)]
  OPS --> DB
  REST[REST, MCP, agents, old pages] --> OPS
```

- **Outbox** (`lib/sync/engine.ts`): `mutate(entity, op, payload, { key, tempId })` writes the change to IndexedDB, then sends batches of up to 50 in order. A change stays until the server answers for it. `applied`/`duplicate` remove it; `rejected`/`conflict` hold it and every later change to the same `key` (other records go on); `blocked` (a change before it in the same batch failed) or no answer leaves it to go again. Changes of another account on the same device are never sent.
- **Server push** (`lib/sync-server/push.ts`): each change is `dispatch(actor, op, args)` inside `withTransactionHook`, which writes the receipt in the transaction of the change (a crash leaves both or neither). A change seen before is answered from its receipt. `tmp_` ids are swapped for real ones (in the batch and from earlier receipts). Allowed changes: `person.update`, `tie.add|update|remove`, `relation.add|update|remove`, `view.pin|unpinAll`.
- **Shared page text** (`lib/sync-server/doc-store.ts`): see the header of that file. Edits are logged before they are acknowledged; a persist (2 s idle, at most 10 s while typing, when the last person leaves, before an export or a copy, on SIGTERM) writes the JSON with `updatePage` and the state with its `json_hash`, and clears the log, in one transaction. A write made another way is applied to the state that matches the old JSON and merged (`reconcile`), never replacing what is typed.

### Merge policy per kind

| Kind | Rule |
| --- | --- |
| A card's single field | last writer wins by server order. The value replaced stays in history; the answer names whose it was and the page shows "Also changed by <name>" with Undo |
| A card's lists (facts, sources, tags, versions, markers) | item merge (`mergeList`): additions of both stay, a removal stays removed; one item changed both ways is a conflict the person resolves (Retry as mine, or Discard to the recovery list) |
| Relationship lines, relations | operations in order; a line removed by someone else makes a later edit of it `404` (held, with Retry and Discard) |
| Chart placements | last writer wins (not history, as before) |
| Page text | Yjs CRDT; every character typed by anyone is kept; order inside a paragraph decided by Yjs |
| Page title | a `Y.Text` in the same document |

### History and undo

- One change sent by the outbox is one operation, so one history entry, with the usual merging of a burst (`key: person:<id>`, 10 minutes, the same person). A change replayed after a lost answer is answered from its receipt and makes no entry.
- Shared page editing is written by `updatePage` with the key `page:<id>`, as the editor's saves were: a burst is one entry. Edits by several people in one persist are one entry named "Anna, Boris".
- An undo or rollback from the History panel writes the JSON; the doc store merges that into the open copies. `api()` waits for the outbox and the open pages (`flushSaves`, `sync.settled`) before an undo, so it takes back the latest edit.
- An agent's stamp rules are unchanged: tokens cannot use the sync routes at all (`lib/access/policy.ts`).

### Failure matrix

| Failure | Outbox | Shared page | Tested by |
| --- | --- | --- | --- |
| network drops a request | retried with backoff | provider retries the POST; on reconnect sends everything the server lacks (state vectors) | `tests/sync-sim.test.ts`, `tests/sync-engine.test.ts` |
| answer lost after the server applied | replay answered from the receipt | Yjs ignores an edit it holds | sim (`loseAnswer`), `tests/sync-doc-store.test.ts` |
| request delivered twice | receipt | logged once | sim (`duplicate`) |
| server restarts mid-batch | each change commits with its receipt; the rest go again | log on disk before the answer; persisted at the next start | sim (`crashMidBatch`), doc-store "crash right after" |
| 5xx, 408, 425, 429 | backoff, `Retry-After` | same policy | engine tests |
| 401 | waits for sign-in (indicator), resumes on focus | same | engine tests |
| 403, 404, 422 | held with the reason; Retry or Discard (to recovery) | — | engine tests, push tests |
| 409 list conflict | held: Resolve conflict | — | engine tests |
| offline for long | kept in IndexedDB, count shown | the page's copy keeps the document; merges on reconnect | sim, `tests/ui/sync-collab.mjs` |
| tab killed mid-edit | outbox on disk | the page's copy | `tests/ui/sync-collab.mjs` |
| IndexedDB full, missing or taken away while open | memory, indicator says not kept on this device; the tab asks before it closes | the edit is sent all the same; the text is put into a new connection, or the person is told that it lives in this tab only | store tests, `tests/sync-doc-restore.test.ts` |
| a store that opens late, or that another tab wrote into | — | the page is not called saved before the store has been read through | `tests/sync-doc-restore.test.ts` |
| the page is gone (deleted, or not in the restored copy) | `404`, held | the unsent text goes to the recovery list, the person is told once, the asking stops | `tests/sync-doc-restore.test.ts` |
| 401, 403, 5xx or no line for a page edited together | — | the text stays in IndexedDB, marked unsent, and is sent when the server takes it; never moved | `tests/sync-doc-restore.test.ts` |
| the recovery list cannot be written | the change stays in the outbox | the device's copy stays as it was; the page opens without it, and the next visit tries again | `tests/sync-engine.test.ts`, `tests/sync-doc-restore.test.ts` |
| unreadable record | moved to the recovery list, never sent or dropped | — | store tests |
| cache missing or broken | — | rebuilt from JSON under a new epoch; a browser with the old epoch keeps its copy in the recovery list | doc-store tests |
| a restore or a replacing import while a page is open or offline | a batch made against the old archive is refused 410 `restored` and kept aside whole | every page gets a new epoch; an old-epoch edit is refused 409 `restored`; the browser keeps its text in the recovery list and reads the page again | `tests/sync-restore.test.ts`, `tests/archive.test.ts` |
| the page written another way meanwhile | — | three-way merge into the live state | doc-store tests |
| JSON refused (too big, title too long) | — | edits stay in the log; tried at the next edit | doc-store tests |
| a page is deleted, moved, copied, compared or taken back while someone types in it (its person deleted or merged, an undo, a rollback, a draft accepted) | — | `settlePages()` writes open pages first, at the doors of the operations, so the last seconds are in the history and come back with an undo | `tests/pages-settled.test.ts` |
| export or copy while typing | — | `writeOut()` writes open pages first | doc-store "copy of the archive" |

## A page's copy on the device, and several tabs

Every tab with the page open writes into one IndexedDB database (`lib/sync/page-store.ts`), in the form y-indexeddb gave it, so 1.12 opens it after a return and 1.13 opens what 1.12 wrote. Web Locks exist only on https and localhost, and a family server is often a plain address on the home network, so tabs agree through transactions alone: IndexedDB runs one at a time over a store.

- Three notes stand beside the words: `born`, a name of its own for every time the store was begun (another tab may have emptied or deleted it meanwhile); `epoch`, the state they are of (a tab of another state neither adds nor takes away), and `sent`, the last update the server has confirmed. Marks in `localStorage` (`:epoch`, `:dirty`, `:owed`, `:synced`) say the same without opening anything; when the two disagree, the page is taken for unsent. A copy 1.12 left has no notes: from the moment 1.13 reads it, it counts as unsent until the server has confirmed it. At the start of the app the copies without any mark (the browser had no room for one) are looked into, and what is unsent there is sent (`unknownPages`).
- A copy goes in one order (`partWith` in `lib/sync/page-aside.ts`): all of it is read, also what other tabs have put there since; the text is written into the recovery list and seen to be on the disk; then the copy is emptied, in one transaction that is refused when a word was added after the reading or the copy is of another state by now. Refused, it begins again. Unreadable, the copy stays. Words that neither the copy nor the list could take stay in the tab, which says so, and are tried again every 5 s.
- `tests/sync-tabs.test.ts` walks two devices with up to three tabs each through random orders of typing, closing, killed and frozen tabs, a full, nearly full, slow or failing disk, no network, refusals, restores, deleted pages, other accounts and copies that 1.12 left, with one rule: every word typed is on the server, on the device or in the recovery list, and nobody sees another account's. At the end the app is started without opening a page, and has to find by itself what is not sent. `pnpm test:tabs 5000` walks on from a new seed.

## Restore and import: epochs

A restore puts back an older copy of the database, and a replacing import swaps the whole tree. Both used to keep the shared-editing state (`page_ydocs`, `page_yupdates`) and its epoch, so an open tab, or a browser offline for a week, held a Yjs state with the *same* epoch and could merge text typed after the backup back over the restored page. Now there are two epochs, both rotated by those two events:

- **Page epoch** (`page_ydocs.epoch`): a restore deletes every row of `page_ydocs` and `page_yupdates` in the copy while it is checked (`inspectDatabase` in `lib/ops/archive.ts`, before the swap at the next start); a replacing import calls `pagesReplaced(ids)` (`lib/live.ts`) for the pages it removed, which runs `forgetSharedStates` in `lib/sync-server/doc-store.ts`: open lines are closed and the rows go. Each page is made again from its JSON, under a new epoch, at its next load. An update carrying the old epoch is refused `409 {code: 'restored'}`, never merged. The browser (`lib/sync/doc-provider.ts`) reconnects, sees the new epoch in `init`, and if its copy has words the server does not (or anything unsent) keeps it aside whole (`keptCopy` in `lib/sync/kept-page.ts`), announces it, clears its local document and reads the page from the server. A copy with the same words leaves no entry. The order is fixed (`lib/sync/page-copy.ts`): keep, see that it is on the disk, delete the copy, then its marks; stopped anywhere, the next visit begins again, and the entry's key is made from the text, so there is one. A page the server no longer has gives an EventSource nothing but a closed line, so the browser asks with an ordinary request (`askWhy`): only a `404` from a server whose `sync/config` answers and edits pages together means the page is gone.
- **Archive epoch** (`settings.syncEpoch`, `lib/sync-server/epoch.ts`): the outbox sends the epoch it last heard (from `GET sync/config` or an earlier push answer, kept in `localStorage`). A restore writes a new one into the copy, a replacing import rotates it; a batch naming another epoch is refused as a whole, `410 {code: 'restored', epoch}`. The engine moves every waiting change into the recovery list (`restored:<id>`), the page learns the new epoch, refreshes what it shows and says so once. A browser that has heard no epoch yet (first visit, an older page) is not refused.
- **Recovery list** (Settings): a page copy shows its title and first words with **Restore as a new page** (a page of the same person, one paragraph a line; marks are not carried) when the page still exists, and Export as a file always holds the full state; kept changes show what they were.

Not covered: text typed on a device that never reconnects stays in that browser (its copy there is only emptied when the page meets the new epoch); a restored copy older than this change has no epoch setting, so the first reader of it makes one.

## Privacy and permissions

- Sync routes are for the app's own pages: tokens and viewing links are refused. Each change is checked by its operation as on REST.
- Only editors and the owner join a shared page, and only pages they can see (`getPage`). **Readers never receive the Yjs state**: it holds mentions of hidden relatives by name, which `getPage` scrubs from the JSON for them. Readers read the JSON as before and see changes through the live channel.
- The browser stores are per account (`folkbranch-sync:<user>`, `fb-page:<user>:<page>`); another account on the same device is never shown or sent them.

## What remains available offline

The service worker caches application code and public map geography, never `/api` responses or archive media. After the first paint an authenticated tab fetches every window ahead (the card, pages, search, adding a relative and the map first; on a slow line the rest wait for a quiet spell; a browser set to save data gets only those first) and the map data, so an already-open app can keep working through a connection loss. Over plain HTTP there is no service worker: the windows are still fetched, the map data is not. The export code and fonts are fetched ahead too, so a picture or a PDF can be saved without the server (not where the browser is set to save data, nor over plain HTTP). A card's printable sheet needs the server. Page text that has been opened is persisted locally by Yjs; queued edits are persisted by the outbox. A previously unopened page has no local text copy, and photos or documents are not prefetched, so opening those needs the server. Reloading while offline shows the standalone offline page; it cannot display the private archive. Keep the same browser profile and its site data until queued changes have synced.

## Compatibility

- New tables only: `sync_receipts`, `page_ydocs`, `page_yupdates` (`drizzle/0023_sync_engine.sql`). No column changed, nothing moved. An archive from v1.0.0 to v1.9.0 opens as before (`tests/migration-published-versions.test.ts`), and a copy from this version restored into an older one is refused as "from a newer version", as with any migration; the previous version opening this data folder ignores the new tables.
- `pages.content` is written in the same form as before (BlockNote JSON, every default filled in, which the editor did already). `tests/sync-page-doc.test.ts` takes every page of every fixture through Yjs and back: equal to BlockNote's own reading, every word, mark, mention, citation, tag and page link kept, idempotent.
- REST, MCP and agents are unchanged.

## Bundle and speed

Yjs, y-prosemirror, the page's copy and awareness load only with the page editor (`components/editor/page-editor.tsx` is already loaded on the Biography tab), not on the card or the chart. The outbox is a few kilobytes and loads with the app. Numbers are in the release notes of the commit that measured them (see "Measured" below).

## What is done, and what is left

Done: the outbox with its store, retry and status; push with receipts and last writer wins; shared page text with persistence, reconcile, presence and per-user undo; card fields and markers, relationship lines, chart placements through the outbox; the global indicator; the recovery list in Settings; the switch.

Left for follow-ups (they still save through their REST routes, with the existing toasts):
- relations from the chart's menus and dialogs (`components/family-app.tsx`, quick add), creating and deleting people, pages' tree moves and icons, places, stories, media, settings, views (create, delete), marker kinds;
- an offline-created person (needs temporary ids across the graph);
- readers' live read-only view of a page being typed (needs a scrubbed projection of the document);
- moving the transport to WebSockets (Hocuspocus) if a deployment needs many people on one page.

## Risks

- A page's copy grows with every edit until the page is opened again, which folds more than 200 updates into one; copies all on the server and unused for long are emptied (`lib/sync/page-cache.ts`).
- Two browsers that each made a Yjs state from the JSON on their own would duplicate text when merged. Only the server makes a state; a browser without one waits for the server (offline first visit: read-only).
- Many people on one page over HTTP/1.1 use one SSE connection each beside the live channel (browsers allow six per host); Caddy speaks HTTP/2.
- A broken cache loses the edits logged since its last persist on the server; every browser that typed them still has them and puts them in the recovery list.

## Measured

- Card path (loaded with the app): the outbox, its store, retry and overlay are about **4.9 kB gzipped** (esbuild, minified: `lib/sync/index.ts` 4.3 kB + `lib/sync/react.ts` 0.5 kB). Yjs is not in any initial chunk of `/` (checked in `.next/server/app/page_client-reference-manifest.js`).
- Editor only (lazy): Yjs, y-protocols awareness, y-indexeddb, y-prosemirror and the provider are about **28 kB gzipped** on their own; Next's chunk that carries them with BlockNote's collaboration extension is 63.6 kB gzipped, loaded with the page editor on the Biography tab.
- `tests/ui/perf-sidebars.mjs` (opening cards and panels, 600 people) passes unchanged.

## Tests

| Suite | What it proves |
| --- | --- |
| `tests/sync-sim.test.ts` | model-based (fast-check, 30 runs) outbox over the real server code with drop / lost answer / duplicate / server crash mid-batch / 503 + Retry-After, offline and restarting browsers: every change applied exactly once, none lost or left unsent, order per record, last applied wins; and 25 runs of three Yjs copies with offline, dropped and duplicated edits: every word ends in every copy and in the stored JSON, all copies identical. Mutation-checked: removing the receipt lookup, or sending before the store write, makes it fail |
| `tests/sync-engine.test.ts` | retry schedule, classification, persistence before network, batching, offline, backoff, stall, 401, held refusals per record, conflict, discard to recovery, blocked answers, temp ids, restart, other accounts, unreadable records, IndexedDB (fake-indexeddb): reopen, corrupt record quarantined, full quota, no IndexedDB |
| `tests/sync-push.test.ts` | operation path with history, receipts and replays, other accounts, temp ids across batches, blocked order, two fields both kept, same field last-writer-wins named with undo, list merge, readers/tokens/guests refused, unknown ops, receipt atomic with the change |
| `tests/sync-doc-store.test.ts` | no write for an unchanged page, log on disk before the answer (crash), one history entry per burst with both authors, concurrent typing converges, duplicate edits, merge with an outside write, undo reaches open copies, refused write keeps the log, broken cache rebuilt under a new epoch, a copy of the archive taken while typing holds the text and opens, permissions |
| `tests/sync-page-doc.test.ts` | every page of every released fixture (v1.0.0 to v1.9.0, small and large) through Yjs and back: equal to BlockNote's own reading, every word, mark, mention, citation, tag and page link kept, idempotent; writing one version over another |
| `tests/ui/sync-collab.mjs` | two people typing at once (no lost letters, same text, cursors, presence chip, saved to the server, one history entry), offline typing merges on reconnect, a tab closed offline is sent at the next app start, the server unreachable, two fields of one card by two people, same field with "changed by" and Undo, refused change held and discarded into Recovery, export; at 914 and 390 |
