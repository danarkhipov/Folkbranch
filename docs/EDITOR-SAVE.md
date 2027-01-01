# Saving a page in the editor

> **Since the sync engine (docs/ARCHITECTURE-SYNC.md), pages are edited together through Yjs by default.** Everything below describes the save queue, which is now the fallback: it is used when shared editing is off (`FOLKBRANCH_COLLAB=off`, the instant rollback) and its guarantees and tests still hold in that mode (`tests/ui/editor-save*.mjs` run with the switch off). In shared mode the editor binds BlockNote to a Yjs document (`lib/sync/doc-provider.ts`): every keystroke is in IndexedDB at once, sent to the server within about 120 ms, logged on disk before it is acknowledged (`page_yupdates`), and written to `pages.content` through `updatePage` after 2 s of quiet (at most every 10 s, when the last person leaves, before a copy or an undo). There is no draft offer and no conflict box in that mode: concurrent text merges character by character, and the one save indicator in the main bar shows the state. The retry pauses (1, 2, 4, 8, 15, 30 s with jitter, `Retry-After`) are the same function for both modes (`lib/sync/retry.ts`).

This is the audit of how a biography page is saved, what was wrong with it, and what is guaranteed now. The code is in `lib/save-queue.ts` (the queue, a pure state machine), `lib/autosave.ts` (the local draft), `components/editor/` (the editor), `components/save-status.tsx` (what the person sees), and `updatePage` in `lib/ops/pages.ts` (the server). Nothing in the archive changed shape: the draft lives in the browser only, and the API only gained two optional request fields.

## Before (what the code did)

**When it saved.** `onChange` of the BlockNote editor and of the title field called `change()`, which waited 700 ms after the last keystroke and then sent. Also: on `pagehide` (a `keepalive` fetch when the body was under 60 000 *characters*), and on unmount of the editor (page switched, card closed, person changed) one last send. Not on blur, not on `visibilitychange`, not on Escape. `beforeunload` asked for confirmation only when the last send had failed.

**What it sent.** `PATCH /api/v1/pages/:id` with the whole document and the title, plus `baseUpdatedAt` (the page's `updatedAt` the text was typed on). Never a diff. A request with `baseUpdatedAt` that no longer matched got `409`; without it (the "Keep mine" button) it was last-write-wins.

**Versioning.** `pages.updated_at` (a millisecond timestamp, raised by every write and by an undo) is the revision. There is no ETag. The history entry of a page edit has the key `page:<id>`, and edits by one person within 10 minutes of the newest entry merge into one entry (before = the text before the first, after = the last).

**What the person saw.** Nothing while saving and nothing when saved. `waiting` ("No connection...") after a 5xx or a network error, `failed` after any other 4xx, a conflict box after 409.

| Situation | What happened before |
| --- | --- |
| network error, offline, 5xx | draft kept; one retry every 5 s, forever, no growth, no jitter; `online` also retried |
| 408, 429 | treated like a permanent refusal (`status < 500`): **saving stopped for good** until the page was reloaded; no `Retry-After` |
| 401 (session ended) | the same: "Could not save", no way to sign in, no retry, later typing not even mirrored |
| 403, 404, 413, 422 | "Could not save", stopped, no explanation, no way to get the text out |
| 409 | a box with two links; "drop mine" threw the person's text away |
| timeout / hang | no timeout: one request could hold the queue for minutes (the browser's own limit) |
| answer lost after the server saved | the retry carried the old base, got `409`, and showed a **false conflict against the person's own text**; "Show the new one, drop mine" then dropped later typing |
| typing while a save is out | sent next, answer of the old one only moved the version: correct |
| editor closed with a failed save | no more retries (`closed`); the text waited in the draft for the next visit |
| reload with unsaved text | the draft was put into the editor **silently** and saved at once (a toast said so afterwards) |
| tab hidden on a phone | nothing (only `pagehide`, which phones often do not send) |
| keepalive | measured in characters, not bytes: Russian text is 2 bytes a letter, so a 40 000-letter page was refused by the browser silently |

**Undo.** `PageEditor` was keyed by `page.updatedAt`, so any read of the page that returned a new version **rebuilt the editor**: ProseMirror's undo history, the caret and the selection were lost. Any `qc.invalidateQueries()` did that (the app-level undo, "clear the chart"). The editor's Ctrl/Cmd+Z never reached the app's undo (`undo-keys.ts` ignores keys inside an editable), and the other way round: correct. Reading the open page again after an undo made elsewhere was impossible (`page` queries were excluded from the live refresh), so the editor kept showing the undone text and the next save got a `409`.

**Other findings.**
- The draft was written only when a send started, when the tab hid, or when the editor closed. A crash inside the 700 ms pause, or typing after a refusal (`held`), was not mirrored.
- "A new blank page is not kept" deleted the page with an unconditional `DELETE` (and the whole subtree). Text put into that page from another window, or a page made inside it, was deleted with it.
- A rename in the page tree raised `updatedAt` without telling an open editor of that page: the next save got `409`, or, if it passed, wrote the old title back.
- Server: `updatePage` read the row, compared the version and wrote in separate steps; it accepted `content: []` over a full page, any size up to the 60 MB body limit, and every identical request raised `updatedAt` and touched the history again.
- A file pasted into the page is uploaded first (`POST /media`); a failed upload leaves BlockNote's own empty "add" block (nothing points at a file that is not there), but gave no word to the person.

## After (what is guaranteed)

1. **Text is never dropped.** While there are unsaved changes the document is mirrored to a draft in `localStorage` (`page-draft:<page id>`, with the base version, a fingerprint of the saved text it stands on, the time and the user) within 250 ms of each change, and again when a send starts, when the tab hides and when the editor closes. The browser store can throw (quota, private window): the draft then lives in this tab's memory. IndexedDB is not used on purpose: it cannot be written while a tab is closing, `localStorage` can. The draft is removed only after the server confirmed **exactly** that text (a counter of changes says whether more was typed during the request). No draft is dropped for its age. On a shared computer each account has its own: when another account's text is in the page's place, it is neither moved nor written over, and this account's goes to `kept-draft:<user>:<page id>`, where a sign-out puts it too; both are read. drafts of readers are never made (a reader has no editor); a draft is offered only to the account that typed it. The editor's content is never replaced, cleared or reloaded from the server while there are unsaved local changes.
2. **One queue per page, newest text wins.** One request at a time; text typed during a request is sent next; the answer to an older request only moves the base version forward. The queue is separate from the editor: closing the card or switching page **detaches** it and it goes on retrying until the text is saved; opening the page again picks the same queue up and shows its text and status. If a closed page's save hits something that needs the person (a refusal, a conflict, a session that ended, or the five planned tries used up) a toast says so once (`components/save-trouble.ts`), because its screen is gone.
3. **Retries by themselves.** Transient failures (network error, timeout after 30 s, 5xx, 408, 425, 429) are retried after 1, 2, 4, 8, 15 s, then every 30 s, each with ±20 % jitter, for as long as the tab is open; `Retry-After` is honoured (never shorter, at most 5 minutes). Also at once: when the browser comes back online, the window gets focus, the tab becomes visible, or the person presses Retry now. After the five planned tries the status becomes "Couldn't save", with a copy-out (text, Markdown, JSON; or a text box to select if the clipboard is refused), and the tries go on. Permanent failures are not retried blindly: **401** asks to sign in again in a new tab (the page is not left, the draft is kept, Retry or showing the tab saves it); **403, 404, 413, 422 and other 4xx** stop, keep the text, say why and offer Retry and copy; **409** waits for a choice.
   A page that is gone (a `404` from a write that changes nothing, from a reading, and an answer from `sync/config`) is no place to offer a draft: it goes to Settings, Recovery (`lib/sync/gone-drafts.ts`), written there first and taken from the drafts after, once per run of typing. The drafts already in a browser are looked through at the start of the app.
4. **Flush on leaving.** The queue is flushed on blur (the cursor leaves the page), on `visibilitychange` to hidden, on `pagehide`, when the page is switched or the card closed. Requests up to 60 000 **bytes** go with `keepalive`, so they finish after the tab is gone. `beforeunload` warns only for text that a failure is holding or that is too big to send with keepalive. An undo, a rollback or a person's undo-by-key first waits (up to 4 s) for the open pages, and those closed a moment ago, to be saved (`flushSaves`, called from `api()` for the `history/.../undo|rollback|undo-person` calls), so it takes back the latest edit and leaves no later text behind it.
5. **Conflicts never lose either version.** A `409` (or the page being seen to change under unsaved text) shows "This page was changed elsewhere" with *Keep mine* (saved as a step of its own; the replaced version stays one Undo away in the history), *Use theirs, keep mine as a copy* (mine becomes a new page "<title> (my version)" beside this one; only after that succeeded is it dropped from the editor) and *Compare* (a line diff of the two). A page read again while the editor is clean and the cursor is elsewhere is refreshed in place; if the cursor is in the text it waits for the cursor to leave; if there is unsaved text it is a conflict, not a replacement. After a reload, text found in a draft is **offered**: the editor is read-only and shows the server's text, with *Restore unsaved text from <time>*, *Compare* and *Discard*; restoring text typed on an older version of a page that changed meanwhile ends in the conflict choice above.
6. **Undo.** (a) The editor is no longer rebuilt when the page is read again, and a server response never sets the content, so ProseMirror's Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z work across the debounce, across saves and after refreshes. (b) One editing burst is one history entry (the key `page:<id>`, 10 minutes after the last save); an overwrite after a conflict (`separate: true`, sent with no version) is an entry of its own. The History panel, the Undo toast and the app's Ctrl/Cmd+Z take back that entry exactly, also after a reload. (c) An undo of a page change made in this window or another refreshes the open editor (page reads are part of the live refresh now) unless there is unsaved text, which makes it a conflict to choose from. (d) Keys inside the editor or the title belong to the editor, outside them to the app's undo (`undo-keys.ts`, unchanged): neither triggers the other.
7. **The server is atomic and strict** (`updatePage`): the shape (a list of block objects) and the size (8 MB of stored text, `413`) and the title (text, up to 1000 characters) are checked before the row is touched, all in `422`/`413`; the version check, the empty-page guard and the write are one transaction; a request that asks for what the page already is writes nothing (no new version, no history entry), so a retry after a lost answer is not a conflict and creates no duplicate; a save that turns a page with 40 or more letters (or a photo, a file or a page link) into an empty one is refused with `422` unless the request says `intentional: true`. The editor sends `intentional` whenever the document it holds is empty, because there deleting everything is the person's own, normal, undoable edit; a client with a broken copy, an agent that sent `""`, or a truncated request cannot empty a page by accident. A blank new page is deleted with `DELETE /pages/:id?ifBlank=1` (`ifBlank` in `delete_page`), which is refused with `409` once the page has a title, text or a page inside it.

### States of the queue

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> dirty: change
  saved --> dirty: change
  dirty --> saving: pause (700 ms), blur, hide, close
  saving --> saved: confirmed and nothing newer typed
  saving --> saving: confirmed, newer text typed: send it now
  saving --> retrying: network, timeout, 5xx, 408, 425, 429 (try 1-5)
  retrying --> saving: 1, 2, 4, 8, 15 s +-20 %, Retry-After, online, visible, Retry now
  retrying --> stalled: five tries used
  stalled --> saving: every 30 s, Retry now
  saving --> auth: 401
  auth --> saving: visible, online, Retry now
  saving --> rejected: 403, 404, 413, 422, other 4xx
  rejected --> saving: Retry now only
  saving --> conflict: 409
  dirty --> conflict: the page changed elsewhere
  conflict --> saving: Keep mine (no base version)
  conflict --> idle: Use theirs (mine copied to a new page first)
```

### Retry schedule

Try 1 fails: wait 1 s; 2 fails: 2 s; 3: 4 s; 4: 8 s; 5: 15 s; then every 30 s. Each wait is multiplied by a random 0.8 to 1.2. A `Retry-After` longer than that wait replaces it.

### API changes (for `docs/FOR_AGENTS.md` readers)

- `update_page` / `PATCH /pages/:id` takes `intentional` and `separate` (booleans; `separate` makes the edit a history entry of its own). Replacing a page that holds text with an empty document without it is `422`. `baseUpdatedAt` behaves as before, except that a request that asks for what the page already is succeeds whatever the version.
- `delete_page` / `DELETE /pages/:id` takes `ifBlank` (`?ifBlank=1` on REST).
- New `4xx`: `413` (document over 8 MB), `422` (not a list of blocks, bad title, would empty a page).

## How it is tested

| Guarantee | Test |
| --- | --- |
| queue: backoff 1, 2, 4, 8, 15, 30, jitter, Retry-After, classification, only one request, latest text once, old answer never marks newer text saved, timeout abort, detach and reattach, flush, hide with keepalive, conflict, permanent refusals | `tests/save-queue.test.ts` (fake timers) |
| draft: kept, memory fallback, any age, two accounts in a browser that is nearly full | `tests/autosave.test.ts` |
| the text of a page: weight (what counts as empty), lines, line diff | `tests/page-text.test.ts` |
| server: shape, size, empty guard, atomic, idempotent, retry after lost answer, history per burst, undo, concurrent writers, `ifBlank` | `tests/page-save-server.test.ts` |
| failure injection in a browser: abort, 500, 503, 429 + Retry-After, 401, 403, 404, 413, 422, hang, lost answer, offline, wake | `tests/ui/editor-save.mjs` (`faults()` in `tests/ui/lib.mjs`) |
| reload and restore, close card, switch page, pagehide/hidden/blur flush, two windows, Ctrl/Cmd+Z, one history entry, exact undo, blank page | `tests/ui/editor-save-leaving.mjs` |

## Known gaps

- A document over 60 000 bytes cannot be sent with `keepalive` when the tab closes. Its draft is written, the tab warns before closing, and the text is offered at the next visit.
- A document is sent whole each time (no diff). A very large page on a slow line is therefore slow to save, but never wrong.
- When the cursor stays inside the text, a change made elsewhere is shown only after the cursor leaves it (or becomes a conflict at the first keystroke).
- "Use theirs" needs the network to make the copy; offline the choice fails with a message and nothing changes.
