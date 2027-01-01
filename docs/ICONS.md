# Icons

The app draws its icons from [Lucide](https://lucide.dev) (`lucide-react`) and uses no emoji anywhere. The genogram catalogue also takes a few signs from [Tabler](https://tabler.io/icons) (`@tabler/icons-react`, MIT) and draws a few of its own (`components/genogram-special-icons.ts`).

## Audit

| Where | What it used | Now |
| --- | --- | --- |
| All UI icons (80 files under `components/`) | `lucide-react` | kept |
| Genogram marker badges, the legend, own marker kinds | Lucide: the catalogue in `components/genogram-icons.tsx`, any other icon loaded by name (`components/lucide-icon.tsx`) | kept |
| Own marker kinds' uploaded pictures | PNG, SVG or WebP data URL drawn as `<img>` (the owner's own artwork, not an icon set) | kept |
| Page icons | one emoji stored per page (`📖`, `🎖️`, `📄` ...); a 12-emoji picker | Lucide, `lucide:name`; searchable picker (`components/page-icon-picker.tsx`), drawn by `components/page-icon.tsx` |
| Demo family pages (`lib/demo-data/demo-text-*.ts`) | emoji | `lucide:name` |
| Warning, place and link marks in the card, the page editor, imports and settings | `⚠`, `📍`, `🔗` as text | Lucide `TriangleAlert`, `MapPin`, `Link2` |
| Marker `glyph` field of the catalogue | one-letter text hints (`♛`, `⚒` ...), never drawn | kept as data; the guard test skips `glyph:` values |
| Text symbols (arrows `→ ↔`, `†`, `∞`, `©`) | plain text characters | kept; they are not emoji |
| Charts, legend swatches, timeline, fan chart, loader (`<svg>` in `components/`) | inline SVG drawings of data | kept; they are graphics, not icons |
| App logo (`components/logo.tsx`, `app/icon.svg`) and AI provider logos (`components/brand-icons.tsx`) | brand artwork | kept; trademarks, not UI icons |
| BlockNote editor interface (formatting toolbar, block type list, colour picker, link bar, side menu, slash menu, table handles, picture, video, audio and file blocks) | BlockNote's own bundled Remix icons (`react-icons`) | Lucide, see below |
| Other icon packages in `package.json` | none (`radix-ui` is behaviour only) | nothing to remove |

## A page's icon

- **Stored form:** `lucide:<name>` with a kebab-case Lucide name, for example `lucide:scroll-text`. The prefix is the format's version: a different set later would get another prefix and this one would keep reading. `''` means no icon of its own and is drawn as `file-text`.
- **`normalizeIcon(value)`** (`lib/icons.ts`) is the only reader: `lucide:name` and a bare Lucide name (also an older Lucide name) become the current `lucide:name`; an emoji becomes the nearest Lucide icon through the table there (skin tones, variation selectors and joined sequences are ignored; an unknown emoji, text, markup or anything over 64 characters is `lucide:file-text`); nothing stays nothing.
- **Reading:** the server (`lib/ops/pages.ts`: `listPages`, `getPage`, `readablePages`) and the client (`PageIcon`) both normalise, so an old archive shows correctly before anything is written.
- **Writing:** `createPage`, `updatePage` and a copy store the normalised form. A page that still holds an old value is brought over when it is saved, and every page, history entry and waiting draft is converted once, with a copy first, by the data migration `page-icons-lucide` the first time a version with it opens the archive (also after a restore or an import of an old copy). What each released version could store, and what the migration does: [MIGRATIONS.md](MIGRATIONS.md).
- **Input from outside:** the API, MCP tools and the assistant accept an emoji or a name for `icon` and return only the Lucide form.
- **Picker:** `PAGE_ICON_CHOICES` in `lib/icons.ts` (about 200 icons). After changing it, run `node scripts/page-icons.mjs` to rewrite `components/page-icon-set.ts`, so the bundle holds only those icons. A search reaches every Lucide icon, loaded when first shown.

## The page editor's interface

BlockNote draws its interface with `react-icons`, inlined in its own build, so the glyphs cannot be swapped by an import alias. Nothing from it is drawn any more:

- `components/editor-icons.tsx` gives the editor its own `ComponentsContext` (BlockNote's Mantine components with Lucide inside): toolbar and link-bar buttons get their icon by what they do (the test name BlockNote sets, or the tooltip from the dictionary, so it works in every language), the block type list and every menu row are rebuilt with a Lucide tick and arrow, the side menu's plus and handle and the table handles and the link form's inputs get Lucide icons. `withLucide` gives the slash menu entries Lucide icons by BlockNote's key and drops the emoji entry. `components/page-editor.tsx` turns BlockNote's default interface off and mounts `BlockNoteDefaultUI` inside that context, with the emoji picker off.
- `components/editor-blocks.ts` wraps the picture, video, audio and file blocks, which draw their icons as SVG text outside React, and replaces those icons with Lucide ones (also when the block redraws them).
- Size: 16 px, 2 px stroke, as `components/ui/icon-button.tsx`.
- `react-icons` stays an installed dependency of BlockNote and its unused glyph definitions stay in the editor's chunk; none is drawn. `tests/ui/editor-icons.mjs` opens the side menu, drag-handle menu, formatting toolbar, block type list, colour picker, link form, file toolbar, the empty file blocks, slash menu and table menus at 914 and 390 px and fails on any svg inside BlockNote's or Mantine's elements that does not carry the `lucide` class.

## Keeping it so

`tests/icons.test.ts` fails when an emoji appears in `components/`, `lib/` or `app/` code (comments aside), in any `locales/*.json`, or in a demo page icon. `lib/icons.ts` is the one file allowed to hold emoji: it is the mapping from what older versions stored. `tests/page-icons-compat.test.ts` covers old rows, an old copy of the archive and agents sending emoji.
