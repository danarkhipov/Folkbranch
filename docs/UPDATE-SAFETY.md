# Updates under open pages

When a new version of Folkbranch is deployed, people may have the old one open in their browser, with changes typed and not yet sent, maybe offline. This is what happens then, and why nothing they typed is lost. It builds on the sync engine ([ARCHITECTURE-SYNC.md](ARCHITECTURE-SYNC.md)).

## The handshake

| Piece | Where |
| --- | --- |
| `SYNC_PROTOCOL` (now 2), `MIN_CLIENT_PROTOCOL` (1), `OUTBOX_SCHEMA` (2), `TAB_FORMAT` (3), `BUILD` | `lib/sync/protocol.ts` |
| `BUILD` = version + build time, or `FOLKBRANCH_BUILD_ID`; also Next's `deploymentId` | `next.config.ts` |
| Every request from a page to `/api`: `X-Folkbranch-Client: <build>/<protocol>` | `lib/sync/version.ts` (`watchVersion` wraps `fetch`) |
| Every answer of `/api/v1`: `X-Folkbranch-Server: <build>/<protocol>/<min>/<max>`, and `x-folkbranch-skew` when they differ | `app/api/v1/[...path]/route.ts` |
| The live channel and a page edited together say the server's version when they (re)connect: `event: version`, `init.server` | `app/api/events/route.ts`, `lib/sync-server/doc-store.ts` |
| `GET /api/version`: `{ build, protocol, minClientProtocol, maxClientProtocol, state }`, public, writes nothing; asked on focus at most once a minute | `app/api/version/route.ts` |
| `GET /api/health`: `{ ok, state, build, protocol }`; while the archive cannot be opened `503` + `Retry-After` and `{ ok: false, state: 'failed', reason }` | `app/api/health/route.ts` |

A page that sends no header was built before the handshake: it counts as protocol 1. Programs with a token (MCP, agents, scripts) are not pages: the policy never refuses them; their API is unchanged.

### The policy table (`skew` in `lib/sync/protocol.ts`)

| Page vs server | Name | Reads | Writes | The page shows |
| --- | --- | --- | --- | --- |
| same protocol, same build | `current` | yes | yes | nothing |
| same protocol, other build | `update-available` | yes | yes | "A new version of Folkbranch is ready." Reload / Later; reloads by itself when the person comes back to an idle tab |
| older protocol, `>= min` | `update-available` | yes | yes, through the upgraders of `lib/sync-server/compat.ts` | the same |
| older than `min` | `client-too-old` | yes | **refused**: `426 {reason:'client-too-old', serverBuild, reloadHint}`, never applied | "This page is from an older version of Folkbranch. Reload to continue. Your changes are saved on this device." The outbox pauses (indicator: Waiting for the update) |
| newer than `max` (a rollback, or two versions during a deploy) | `server-too-old` | yes | **refused**: `426 {reason:'server-too-old'}` | "The server was rolled back… will be sent when it is updated again." The outbox pauses and sends by itself when an answer shows the server caught up |
| a file did not load and `/api/version` answers with another build | `stale` | | | "Folkbranch was updated. Reload to continue." Reloads by itself when idle |
| another tab keeps things in a newer way (`TAB_FORMAT`) | `newer-tab` | | this tab writes nothing | "A newer version of Folkbranch is open in another tab. Reload this one…" |
| the server restarts or migrates | (transient) | | retried 1, 2, 4, 8, 15, 30 s with `Retry-After` | the indicator: Saving… / Not saved yet |

`Reload` first sends what waits and writes open pages (at most 5 s), then reloads; what could not go is in IndexedDB and is sent by the new page. Automatic reloads happen only with nothing waiting, no dialog open and no cursor in a field or a page.

## The outbox across versions

- Each record carries `schema`; the store's `meta.schema` says what the outbox is at (`lib/sync/outbox-schema.ts`). Before the outbox is read, `prepareOutbox` brings it forward step by step (`MIGRATIONS[n]`, pure, tested), under a Web Lock so two tabs migrate once. A record a step cannot carry (an unknown kind, a broken record) is moved, as it was, to the recovery list with the reason ("Could not be carried over to the new version"), with Export in Settings.
- Never backwards: a page older than the outbox it finds does not read, send or delete anything in it (`frozen`), and says so. Tabs tell each other their `TAB_FORMAT` over a `BroadcastChannel`; one that hears a higher number stops writing until it is reloaded.
- `TAB_FORMAT` is told and never stored, and is apart from `OUTBOX_SCHEMA` on purpose. 1.13 keeps page copies in a way a 1.12 tab left open would undo, so that tab has to stop; but the outbox itself did not change, and a stored schema of 3 would have 1.12 leave everything that waits alone after a return to it, never sent. Before a word is said the server is asked which version it runs (`GET /api/version`), each time: a page of another version says nothing, so after a rollback one left open does not stop the right ones. A server that cannot be asked (a restart, no line) is asked again every 3 s and nothing is said until it answers. Both directions are tested with the code of the 1.12.0 tag (`tests/sync-tabs-earlier.test.ts`).
- Records of the first sync engine (no `schema`) are schema 1; 1 → 2 adds `schema`, drops a dead screen's wait, refuses kinds the server does not take.

## Compatibility policy

- The server takes writes from pages of `MIN_CLIENT_PROTOCOL` up to its own protocol. Raise `MIN_CLIENT_PROTOCOL` only when a data-shape change makes an older page's writes unsafe; otherwise keep one older protocol (N-1) writable.
- Every protocol change adds a step to `UPGRADES` in `lib/sync-server/compat.ts` and a folder of recorded payloads, `tests/fixtures/sync-protocol/v<n>/`. `tests/update-safety.test.ts` sends every recorded payload to the current server: accepted, applied once, a replay answered from its receipt. Protocol 1's fixtures are recorded now.
- A shim never invents what the page did not say: a protocol-1 delete has no `seen` and keeps its old meaning; a kind protocol 1 never had is refused (`426` in the result, kept by the page).
- REST routes keep their behaviour for MCP, agents and old pages; new fields are optional.
- Schema migrations at start are unchanged: drizzle and data migrations, each in one transaction with a copy first; a stop halfway rolls back and the next start tries again (`tests/migration-published-versions.test.ts`). The server listens only after they ran, so pages see a refused connection or a `502` meanwhile and keep retrying; a change replayed afterwards is applied once (receipts, `tests/sync-sim-versions.test.ts`).

## Deletes and changes across an update

| Case | Rule | Where |
| --- | --- | --- |
| A delete queued offline (card, page, relationship line) | carries `seen`: what the page saw. Applied only if the record is as seen; else `conflict` with `conflict: 'delete'`, no receipt | `deleteGuard` in `lib/sync-server/push.ts` |
| Card | its `updatedAt` and its number of links (parents, children, spouses, lines) | |
| Page | its `updatedAt` and its subtree: a page added inside since is a conflict | |
| Relationship line | its fields | |
| A marker or a fact removed here but changed by someone meanwhile | stays (the list merge keeps their edit); the answer lists it in `kept`; the page says so with "Remove anyway" | `lastWriterWins` |
| The person decides | "N changes need your decision" in the indicator: Keep it (the delete is dropped, a copy kept in Recovery), Delete anyway (`force`), See what changed (opens the card) | `components/sync-status.tsx` |
| A delete of what is already gone | done (`{gone: true}`): a replay, or someone was first | |
| A delete a rule forbids (the main page while others are inside it) | refused with the reason, held; Discard keeps it in Recovery | the operation's own check |
| An edit of a record someone deleted | refused `404` with `deleted: {historyId, by}`; "Bring it back" undoes that delete from history and sends the edit again | `failureOf`, `deletedBy` |
| A page with 50 pages inside | one operation, one transaction, one history entry, one Undo; a replay is answered from the receipt | `deletePage` |
| A kind the server does not know | refused `400 unknown kind of change`, held, kept | |
| Undo after an update | every applied delete is a history entry; undo puts the rows back, data written by old pages included | `lib/ops/core.ts` |

Nothing is deleted from a browser's outbox or recovery list without the person's action.

## Files of the old build (stale chunks)

- Next marks every file with the deployment id; a page of an older build that navigates gets a full reload instead of mixing builds.
- A lazy file of the old build that is gone (`ChunkLoadError`, a failed dynamic import, a missing Server Action) is caught by `watchVersion` (`unhandledrejection` and `error` listeners) and by the error boundary (`app/error.tsx`). The page then asks `/api/version`: it offers a reload only when the server answers with another build, and never reloads into a server that does not answer. A window whose file does not come for any other reason is retried and, failing that, shows its own "Try again" (`components/lazy.tsx`): never a white screen or a dead button.
- The service worker (`public/sw.js`) keeps every `/_next/static` file it served, so a page usually still has its own build's files after a deploy; pages (HTML) and `/api` are always fetched from the network. Dynamic HTML is sent `no-store` by Next.
- **Docker:** the entrypoint keeps the static files of earlier builds on the volume (`/data/.static-of-earlier-builds`, two weeks) and serves them beside the new ones, so an old page's lazy parts keep loading until it reloads. `npm`/standalone installs without the entrypoint do not keep them; the reload offer covers that.

## Rollback

Deploy the older image. Pages of the newer version see `server-too-old` at their next request and hold their writes; nothing newer is written into the older schema. Deploy the newer one again: they send what waited, once. Data written by the newer version stays readable by the older one only as far as `docs/MIGRATIONS.md` says (migrations only add); the copy in `backups/before-migration-*` is the way back for the database. Before using it, read what happens to photos added since: [SELF_HOSTING.md](SELF_HOSTING.md#the-copy-before-an-update).

## For operators

- Check what runs: `curl https://your-host/api/version`.
- Deploy as usual (one container, one volume). Expect a few seconds of `502` while the new one starts: open pages retry quietly and keep everything typed.
- Keep the Docker entrypoint (it keeps earlier builds' files). Behind a CDN, do not cache HTML.
- Set `FOLKBRANCH_BUILD_ID` if your pipeline has its own build ids; otherwise version + build time is used.

## Tests

| What | Test |
| --- | --- |
| policy table, header parsing, 426 enforcement before any write, reads still served, tokens never refused, `/api/version` | `tests/update-safety.test.ts` |
| every recorded protocol-1 payload accepted and applied once; protocol-1 page edit; a kind protocol 1 lacked refused | `tests/update-safety.test.ts` (fixtures in `tests/fixtures/sync-protocol/v1`) |
| outbox migration 1 → 2, quarantine, idempotent, newer outbox left alone, 426 pause and resume | `tests/update-safety.test.ts` |
| guarded deletes (line, card, page), Delete anyway once, already gone, cascade of 51 pages all-or-nothing and idempotent, forbidden delete refused, edit after a delete with Bring it back, removed marker kept | `tests/update-safety.test.ts` |
| model-based: pages of protocol 1 and 2, random deploys, rollbacks, restarts, a raised minimum, reloads (outbox migrated), tab kills, offline, dropped requests and lost answers: every change applied exactly once, none across an incompatible pair, nothing lost, last applied value wins. Mutation-checked: removing the 426 check makes it fail | `tests/sync-sim-versions.test.ts` |
| browser: new build notice (914, 390), too-old page keeps a typed card field and replays it once after Reload, rollback waits and sends when updated (914, 390), a gone file offers a reload with no white screen, typing through a restart window, an offline card delete applied once after an update, an offline delete that meets a change asks and Keep it keeps | `tests/ui/update-safety.mjs` |

## The server restarting

While a new version migrates, the server does not listen, and open pages only see failed requests. `lib/sync/restarting.ts` tells this apart from being offline: the browser is online and every request to `/api` (and the page's own `GET /api/version` probe, every 3 s while it lasts) fails at the network level or answers 502, 503 or 504 for 4 s or more. The sync indicator (`components/sync-status.tsx`) then says "The server is updating or restarting..." (a status for screen readers, no spinner). One answer that works clears it and the outbox is sent at once; offline browsers keep the offline wording. It changes nothing about saving.

## A restore or a replacing import

Open and offline pages meet a restored archive through the same rule as an update: refused, kept, never merged. The server answers an edit or an outbox batch made against the archive before the restore with `409`/`410` and `code: 'restored'`; the page keeps what it had typed as a copy in **Settings → Recovery** (**Restore as a new page**, or export), says so once, and reads the archive again. Details and the two epochs are in `docs/ARCHITECTURE-SYNC.md` ("Restore and import: epochs"); tests in `tests/sync-restore.test.ts`. Operators: after a restore tell people to reload; nothing typed before it is lost, but it is not applied on top of the copy.

## Slow first start

A migration runs before the server answers (see "The server restarting"). The container health check, Fly, Railway and the proxy examples give it 3 minutes or more (`docs/SELF_HOSTING.md`, "Slow first start after an update"); do not shorten them.

## Not covered

- The page already open in a browser today (built before this release) has no handshake: the server keeps taking its writes (protocol 1 is within the window), and it learns of the update at its next reload.
- A real old bundle against the new server is tested by faking headers, answers and missing files, not by serving an earlier build.
- Two tabs of different versions: only a tab of this version or newer respects the outbox schema; the first sync engine's tabs do not know it.
