# Page editor

The editor of a person's pages. Screens import `page-editor.tsx` (the entry).
Read [docs/EDITOR-SAVE.md](../../docs/EDITOR-SAVE.md) before touching how a page is saved: nothing typed may be lost.

| Files | What |
|---|---|
| `page-editor.tsx` | which way the page is edited: together (shared document) or alone (save queue) |
| `editor.tsx` | one page open: composes the hooks below, in an order their effects depend on |
| `use-kept-text`, `use-save-queue`, `use-server-changes`, `use-text-choices`, `use-shown-text`, `save-body` | saving, drafts, conflicts |
| `schema`, `block-menu`, `block-types`, `mark-menu`, `toolbar`, `suggestion-menus`, `source-dialog`, `page-head` | what is on screen |
| `use-paragraph-marks`, `use-page-links`, `text-clicks` | what the app's own marks and links do |

Tests: `tests/save-queue.test.ts`, `tests/autosave.test.ts`; browser checks `pnpm verify --only ui --ui editor,sync-collab,mention-pages`.
