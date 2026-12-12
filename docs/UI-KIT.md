# UI kit: audit and plan

Status: phases 0 and 1 are done (see section 6); the rest is still a plan. The numbers come from `node scripts/ui-inventory.mjs` (writes `docs/ui-inventory.json`); run it again after every phase and compare.

## 0. The short version

The app already has a kit in `components/ui/` (24 files), but it is used next to, not instead of, hand-built controls.

| Fact | Number |
|---|---|
| Source files scanned (components, lib, app) | 145 `.tsx` |
| Raw `<button>` outside `components/ui` | 318 in 77 files (kit `Button`: 85 uses in 32 files) |
| Raw `<input>` / `<textarea>` / `<details>` | 76 / 7 / 14 (kit `Input`: 25 uses, `Textarea`: 4) |
| Different looks of a raw `<button>` (flavours) | 15, plus about 20 `!`-overrides of `.bar-btn` sizes |
| Hand-written ARIA widget roles | radiogroup 18, radio 17, menuitem 11, checkbox 3, switch 1, tab 0 |
| Popovers with their own width and padding | 15 (9 widths, 7 paddings) |
| Dialogs with their own width | 20 dialogs, 10 different max widths |
| Choice-style controls (segmented, chips, choice cards) | about 15 implementations |
| Switches / checkboxes | 5 implementations |
| Radii in use (Tailwind) / CSS | 9 / 17 values (4px to 16px, 50%, 999px) |
| Font sizes in use | 12 in Tailwind (`text-[11px]`, `text-[13px]`, `text-[15px]` are off-scale) |
| Icon sizes in use | 17 sizes (11 to 28); stroke 2 by default, 3 in 4 places, 2.5 in 2 |
| z-index values | 13 in CSS, 9 in classes (1 to 100) |
| `app/globals.css` | 1009 lines, 328 classes, 126 prefixes, 46 `!important` |

The two worst splits: **two button systems** (`.bar-btn` in dialogs, panels and charts; `Button` in settings) and **about 15 ways to build "pick one of these"**.

Headline target: 318 raw buttons and 15 button looks become **1 `Button` (6 variants, 3 sizes) + 1 `IconButton`**; 5 switch/checkbox looks become 1 `Toggle`; about 15 choice controls become 3 (`Segmented`, `ToggleChip`, `ChoiceCard`); 13 pickers become `Select` + `Combobox` + `Menu`; 15 popover looks become 1 `Popover` with 3 widths.

Some things are already done well and are the pattern to copy: `DialogControl` (`.dlg-ctl`, guarded by `tests/dialog-controls.test.ts` and `tests/ui/dialog-controls.mjs`), `CardRow` (`.crow`, `tests/card-rows.test.tsx`), `Toast` (`tests/toast-kit.test.ts`). The plan extends this recipe: one component, one CSS rule, one guard test.

## 1. Inventory by UI job

"Looks" is the count of different visual class signatures (layout classes removed) found by the script. File:line are examples, not complete lists.

### 1.1 Buttons

| Implementation | Where | Look |
|---|---|---|
| `Button` (kit, cva) | 85 uses, 32 files, mostly settings and forms: `settings/account.tsx:71`, `places-tab.tsx:111`, `face-review.tsx:123` | variants default / outline / ghost / danger / destructive / secondary / link; sizes h-6, 8, 9, 11; radius `rounded-lg` (10px) |
| `.bar-btn` | 96 uses, 36 files: `chart-bars.tsx:76`, `text-dialog.tsx:100`, `merge-dialog.tsx:82`, `confirm-dialog.tsx:14` | 36px, 8px radius, transparent, ink-soft text; `.on` = ink fill; `border border-border` added by hand in about 14 places; `!h-7`, `!px-0`, `!px-1.5`, `!h-8` overrides (20 places) |
| `.bar-btn.assistant-entry` | `chart-bars.tsx:154` | 44px gradient button (legitimate exception, one place) |
| `.add-btn` | 8 uses: `person-fields.tsx:58`, `person-family.tsx:54`, `setup-guide.tsx:61` | dashed pill, 36px |
| Text link buttons | 45 uses, 20 files: `person-details.tsx:142`, `genogram.tsx:331`, `places-tab.tsx:91` | underline, 7 variants (`pick underline`, `text-xs text-ink-soft underline underline-offset-2`, accent `text-[#a4502e]` in `settings/ai-overview.tsx:255-284`) |
| Bare text buttons | 31 uses: `story-dialog.tsx:102`, `person-panel.tsx:227` | hover colour only |
| Icon-only remove/edit | 12 + many: `person-details.tsx:144` (size-6), `ai-overview.tsx:320` (size-7), `places-tab.tsx:88` (size-9), `photo-dialog.tsx:175` | 24, 28, 36px, hover colour differs, some hidden until hover |
| `DialogControl` (kit) | 29 uses | 32px (44 touch), the one good icon button |
| Pill buttons | 10: `assistant-panel.tsx:200`, `side-panels.tsx:63`, `page-editor.tsx:271` | `rounded-full border`, h-7 or min-h-9 |
| Choice cards as buttons | 8: `import-dialog.tsx:296`, `cloud-speech.tsx:75`, `cloud-faces.tsx:61`, `plan-badge.tsx:27` | border, p-2 or p-2.5, selected = `border-ink` |
| Field-look triggers (look like a select) | 6: `settings/access.tsx:42`, `account.tsx:62`, `story-requests.tsx:46`, `chart-view-menu.tsx:54`, `genogram-ties.tsx:253` | `border-input bg-white min-h-9 rounded-lg` |
| Hover rows / menu rows | 24 + 11 `.menu-item`: `person-panel.tsx:201`, `page-tree.tsx:402`, `graph-canvas.tsx:316` | heights 32, 36, 40, 44 |
| Private families | `chronicle-icon/-tool/-near`, `tool`, `map-*`, `geno-*`, `tie-*`: 20 | each with its own CSS |
| Big touch buttons | `tell-screen.tsx:11` (`big`), `auth-screens.tsx:17` | `rounded-2xl`, 64px, text-xl; and `buttonVariants({size:'lg'})` |
| No classes at all | 16 | browser look plus global CSS |

Where it shows: Merge dialog (a `Button` "Merge" next to a `.bar-btn` "Cancel", `merge-dialog.tsx:81-82`), confirm dialog, Settings > Setup guide (`add-btn` and `bar-btn border` side by side), Settings vs the person panel.

### 1.2 Toggle groups, segmented controls, radio pills, choice cards

About 15 implementations of "pick one of a few":

| Implementation | Where | Look |
|---|---|---|
| `Segmented` | `person-fields.tsx:179` | `bg-muted p-0.5 rounded-lg`, h-7, active white + shadow |
| Quick-add type switch | `quick-add.tsx:99` | same idea, `p-1`, h-9, active `bg-background` |
| Token client switch | `settings/tokens.tsx:85` | copy of `Segmented`, text-xs |
| Direction switch | `genogram-ties.tsx:278` | `border p-0.5`, active `bg-ink text-white`, min-h-8 |
| View mode (icon-only column) | `chart-bars.tsx:248` | `.bar-btn.on` |
| Follow mode | `map-follow-chip.tsx:57` | `.map-chip-mode` |
| Chips as radios | `link-panel.tsx:76-81, 328, 333` | `rounded-full border`, min-h-8 (44 on touch), active ink |
| Question chips | `story-ask.tsx:36` | `rounded-full border`, min-h-8 |
| Mail presets | `settings/sign-in-methods.tsx:81, 114` | `Button outline` + `aria-pressed:bg-ink` |
| Language row | `auth-screens.tsx:51` | `.bar-btn` / `.on` |
| Choice cards | `import-dialog.tsx:296`, `cloud-speech.tsx:73`, `cloud-faces.tsx:59`, `date-format.tsx:37`, `map.tsx:43`, `plan-badge.tsx:23`, `print-dialog.tsx:199` | `rounded-lg border p-2/2.5`, selected `border-ink` |
| Topic cards | `tell-screen.tsx:75` | `rounded-2xl`, text-lg |
| Colour swatches | `marker-kind-fields.tsx:83` | round, ring |
| Radix `Tabs` used as a switch | `family-overview.tsx:46` | `bg-muted` list |
| Panel tabs | `person-panel.tsx:231` (`.panel-tabs`) | Tabs with 12 CSS overrides |

### 1.3 Switches and checkboxes

| Implementation | Where | Look |
|---|---|---|
| `SwitchRow` (Radix) | `ui/section.tsx`, 26 uses | 36x20, on = ink |
| `Toggle` | `settings/ai-overview.tsx:323` | 38x22, on = green `#4d7a4a`, off `#d8d0bf` |
| Native checkbox | `settings/genogram.tsx:139`, `cloud-speech.tsx:105`, 10 in total | `accent-[var(--ink)] size-4` |
| `role="checkbox"` rows | `map-layers.tsx:63`, `genogram-chart.tsx:70`, `genogram.tsx:316` | text row with a custom mark |
| `aria-pressed` icon toggles | `person-pages.tsx:53`, `chart-view-menu.tsx:50` | filled when on |

### 1.4 Selects, dropdowns, pickers

| Implementation | Where |
|---|---|
| `Select` look `field` (h-9), `small` (h-7), `quiet` (inline) | 43 uses, 23 files (small 12, quiet 9) |
| Person picker: `PersonPopover` (Command in Popover) | `person-pickers.tsx:122`; trigger drawn 6 different ways (section 1.1) |
| Person search: `SearchDialog` (Command in Dialog) | `person-pickers.tsx:81` |
| Menu of items to add: `AddMenu` | `person-fields.tsx:53` |
| Kind picker | `genogram-ties.tsx:132` (searchable grouped list inside a dialog) and `genogram.tsx:256` (marker picker, same job, different list) |
| Icon pickers | `page-tree.tsx:343` (6-column grid popover), `marker-kind-fields.tsx:112-121` (searchable grid) |
| Suggestion lists | `person-fields.tsx:108` (`Hints`, a name that also exists in `ui/hints.tsx`), `TagInput` `:119`, `<datalist>` in `custom-provider.tsx:71` |
| Language | `settings/account.tsx:55` (`Select`) vs `auth-screens.tsx:51` (button row) |
| Date format | `settings/date-format.tsx:37` (choice cards) |
| Place | `places-tab.tsx:80` (`Select`), `person-fields.tsx:67` (`Field` with `suggestions`) |
| Date: month and day | `ui/date-input.tsx` uses `Select small` |

### 1.5 Text inputs, textarea, inline edit, grow-text

| Implementation | Where | Look |
|---|---|---|
| `Input` / `inputClass` | 25 uses of `Input`; about 35 raw `<input className={inputClass}>` | h-9, `rounded-lg border-input bg-white`, focus ring-2 |
| Height overrides | `marker-detail-fields.tsx:44`, `marker-kind-fields.tsx:112`, `page-tree.tsx:379` | `h-8`, `pl-8` search icon (done by hand 4 times: `genogram.tsx:299`, `genogram-ties.tsx:150`) |
| `Textarea` (kit, untouched shadcn) | `ui/textarea.tsx`, 4 uses | `rounded-md bg-transparent shadow-xs text-base`, ring-[3px] |
| `textareaClass` | 6 raw textareas: `story-dialog.tsx:139`, `suggest-dialog.tsx:56` | `rounded-lg bg-white text-sm`, ring-2 |
| Inline edit: `GrowText` + `.inline-input` + `.grow-text` | `person-fields.tsx:17`, `person-details.tsx:58`, `photo-dialog.tsx:259` | no frame (another branch is changing this) |
| `person-fields.tsx` `Field`, `DateField`, `TagInput` | `:67, :152, :119` | a second `Field` with a different meaning than `ui/field.tsx` |
| `InputGroup` (kit) | 1 use | shadcn leftover |

### 1.6 Date inputs

`ui/date-input.tsx` (stepper, year field, two small selects; 2 uses), `person-fields.tsx` `DateField` `:152`, `chronicle-editor.tsx:27` (three numeric inputs), `quick-add.tsx:117` (free text "1920 – 1985"). Another branch changes the compact date control: do not touch before it merges.

### 1.7 Field, label, hint, error

| Implementation | Count |
|---|---|
| `<Field label hint>` (kit) | 14 uses in 7 files |
| Inline `<label className="flex flex-col gap-1 text-xs text-ink-soft">` | 34 (plus 2 with `min-w-0`) |
| `<label className="flex flex-col gap-1 text-sm">` | 4 (`chronicle-editor.tsx:93`) |
| Error text `role="alert"` | 52 uses: `text-xs text-destructive` 22, `text-sm text-destructive` 8, plain 4, boxed (`rounded-lg bg-muted px-3 py-2`, `border-destructive/40`) 4 |
| `Alert` (kit) | 1 use, in `ai-elements/confirmation.tsx` |
| Status text `role="status"` | 32, 7 looks |

The hint sits under the control in `Field`, beside it in `SwitchRow`, in a tooltip (`data-hint`) in bars. Errors have no place in `Field`.

### 1.8 Dialogs, sheets, side panels, popovers, tooltips, toasts, menus

| Job | Implementations |
|---|---|
| Dialog | `Dialog` (20 uses). Widths: `max-w-sm` 2, `md` 3, `lg` 6, `xl` 5, `2xl` 2, `3xl` 1, plus `min(860px)`, `min(1000px)`, `min(1120px)`, `min(1200px)`: 10 widths. Title: `font-serif text-lg font-medium` (most), `text-xl` (`feature-tour.tsx:13`), no size (`person-avatar.tsx:39`), `sr-only` (3). Close: kit control, hidden in 5 and replaced by hand. Padding `p-6` default, `p-4` (`genogram.tsx:292`), `p-0` (`photo-dialog.tsx:28`, `person-pickers.tsx:101`). Hand-built `role="dialog"`: `link-panel.tsx:286`, `map-place-card.tsx:55`, `marker-list.tsx:217` |
| Side panel / sheet | `.panel` (right, 12px inset, 14px radius, `person-panel.tsx:175`); `.float.side-sheet` (left, `top-[60px]`, 12px radius: `side-panels.tsx:222` is 26rem with a `!bg-[#...]` override, `review-panel.tsx:27` is `w-96`); `aside.chronicle.float` (`chronicle-page.tsx:82`); assistant `aside` (`assistant-panel.tsx:146`, `assistant-setup.tsx:154`); `.legend-panel` (17rem); `.link-panel`. Resize edge `.panel-edge` (`panel-size.tsx`) only on some |
| Popover | `Popover` 15 uses. Default `w-72 p-4 rounded-md shadow-md`; overrides: widths w-56, w-64, w-72, w-80, 18rem, 320px, auto; padding p-0, 1, 1.5, 2, 2.5, 3. Hand-built floating boxes (no Radix): `graph-canvas.tsx:312` context menu (`role="menu"`, `fixed z-[60]`), `map-place-card.tsx:55`, `marker-list.tsx` (portal, outside click), `family-app.tsx`, `map-gaps.tsx:42`, `side-panels.tsx` |
| Select popup | `.float` with `!bg-[#fffdf8]` override (`ui/select.tsx`), radius 12 |
| Tooltip / hint | `Hints` (global, turns every `title` into `.hint`, 8px radius) and `ui/tooltip.tsx` (Radix, 1 use, different colours and an arrow), Leaflet tooltips, `.tagname` |
| Toast | `Toast` (one implementation; good) |
| Banner | `DemoShell` line (`demo-banner.tsx:12`), `update-notice.tsx`, `scope-note.tsx` |
| Menu | `.menu-item` (11, one file), popover lists (`person-panel.tsx:200`, `chart-view-menu.tsx:37`, `page-tree.tsx:431`, `assistant-panel.tsx:236`) with row heights 32/36/40/44 |

Surface radii: popover 8, dialog 10, float 12, panel 14, hint 8. Shadows: 5 definitions. Backgrounds: `bg-popover`, `.float` rgba blur, `#fffdf8` hard-coded 28 times in CSS.

### 1.9 Tabs and sub-tabs

`ui/tabs.tsx` (2 users: `person-panel.tsx:231`, `family-overview.tsx:46`; `.panel-tabs` repeats 11 CSS rules to restyle it); settings nav `.settings-item` (`settings-dialog.tsx:100`); map `chronicle-tab` (`map-view.tsx:1061`); `Segmented` used as tabs; the touch rule `[role=tab] min-height 44px` is global CSS.

### 1.10 Lists and rows

| Implementation | Where |
|---|---|
| `CardRow` + `CardRowMain` (kit, `.crow`) | 12 uses, 7 files |
| `ListRow` / `List` | settings (6 uses), wraps `CardRow` |
| `PersonRow` | 4 uses |
| `LegendRow` | `legend-panel.tsx:89` |
| `Row`, `Card`, `Head`, `Chip` local copies | `settings/ai-overview.tsx:32-37` |
| `FactRow`, `SourceRow` | `person-details.tsx:30, 168` |
| `MarkerRow`, `TieRow`, `ModelRow` | `genogram.tsx:170`, `genogram-ties.tsx:337`, `settings/smart.tsx:17` |
| Page tree rows | `page-tree.tsx` (`data-tree-row`) |
| `.geno-row`, `.geno-item`, `.tool-row` | CSS families |
| `row` constant | `chart-view-menu.tsx:37` |

### 1.11 Cards, sections, accordions

`Section` (kit, 34 uses) is a settings block; `Card` copies (`ai-overview.tsx:32` `rounded-xl border bg-white divide-y`; boxes with `rounded-lg border border-border bg-white p-3` 4 times; 47 distinct bordered-box looks); headings 69 uses, 26 looks (`text-base font-medium`, `font-serif text-base font-medium`, `text-[15px] font-semibold`, `text-xs font-medium text-ink-soft`, `font-serif text-lg`). Accordions: 14 hand-written `<details>` in 9 files, summary in 7 looks (`person-details.tsx:329` text-base medium; `settings/assistant.tsx:43` text-xs ink-soft; `settings/genogram.tsx:98` bordered card), plus `Step` in `setup-guide.tsx`, `.tool-steps`, `.legend-body`.

### 1.12 Chips, badges, tags, pills

`.mark-chip`, `.tag-chip` (`tag-0..5`), `.mention-chip`, `.map-chip*`, `.geno-strip` (`genogram.tsx:101`), `RowBadge` (kit), `Chip` in `link-panel.tsx:80` (a button) and `Chip` in `settings/ai-overview.tsx:34` (a span with hard-coded greens and ambers), `plan-badge.tsx`, `import-dialog.tsx:195`, count badges in `chart-bars.tsx:77`. 10 distinct looks in components plus 7 CSS classes. Radii 4, 5, 6, 999.

### 1.13 Empty states, loading

About 30 one-off empty lines, no component: `person-pages.tsx:359` (`text-sm text-ink-faint`), `places-tab.tsx:199` (inherits), `share-links.tsx:101` (`text-xs text-ink-soft`), `genogram.tsx:302` (centred `py-6`), `settings/genogram.tsx:72` (boxed `bg-muted`), `chronicle-page.tsx:99` (`.chronicle-empty`), `side-panels.tsx:132`, `review-panel.tsx:34`.
Loading: `Spinner` (kit, 1 use), `Loader2` by hand (`dictate-button.tsx`, `assistant-panel.tsx:430`, `Button loading`), `LoaderScreen` (`ui/loader.tsx`, 2 uses, good), plain text ("Loading the list of models…" `assistant-setup.tsx:57`). No skeleton anywhere.

### 1.14 Page-level layout

Panel header and close: `DialogControl` is uniform, but the header row is rebuilt in each panel (`side-panels.tsx`, `review-panel.tsx`, `person-panel.tsx`, `chronicle-page.tsx`, `legend-panel.tsx`). Resize edge: `PanelEdge` (`panel-size.tsx`) on 2 of 6 panel types. Bottom bars: `BottomRow`, `.main-bar`, `.view-bar`, `.map-bar` (19 rules).

### 1.15 Design values in use

| Value | Distinct | Most common |
|---|---|---|
| `rounded-*` | 9 | lg 85, md 59, full 48, base 18, 2xl 5, xl 4 |
| CSS `border-radius` | 17 | 50%, 6px, 4px, 999px, 8px, 14px, 11px, 10px, 12px, 16px |
| shadow | 8 in classes, 6 in CSS | |
| font size | 12 | xs 432, sm 188, base 45, lg 30, `[11px]`, `[13px]`, `[15px]`, 12.5px in CSS |
| control height | 31 | min-h-8/9, h-7/8/9/10, 24 and 44 in CSS |
| z-index | 13 in CSS, 9 in classes | |
| hex colours in code | 45 (84 hex uses in CSS) | `#a4502e` 16, `#fffdf8` 10 (CSS 28), `#2f7d4f`, `#d97757` |
| icon size | 17 | 15 (64), 14 (57), 13 (36), 12 (34), 16 (31) |
| icon stroke | 4 | default 308, 3 x4, 2.5 x2 |
| touch rule | 3 targets | 36, 40, 44; `pointer-coarse:` set per component 22 times and in CSS 5 blocks |

Dead CSS is small: 3 classes (`map-era-chip`, `map-era-title`, `map-era-more`); `bn-*` and `leaflet-*` are hooks into third-party markup. The cleanup win is not deleting classes but removing overrides: 46 `!important` and the `!`-modifiers in JSX.

## 2. Proposed kit

### 2.1 Tokens (one file, `app/tokens.css`, imported by globals.css)

| Token | Values | Replaces |
|---|---|---|
| Control height | `--h-sm` 28, `--h-md` 36, `--h-lg` 44. Compact 32 only for `IconButton size="sm"` and `DialogControl`. | 24/28/32/36/40/44, `min-h-8/9/10/11` |
| Touch rule | on `(pointer: coarse)` every kit control gets a hit area of at least 44px (min-size via the token, `--h-sm` and `--h-md` become 44 inside `@media (pointer: coarse)`); written once in the token layer, not per component | 22 `pointer-coarse:` overrides and `[role=tab]`, `.pick`, `.bar-btn` blocks |
| Radius | `--r-sm` 6 (chips, tags, inline code), `--r-md` 8 (controls, rows, menu items), `--r-lg` 12 (popovers, menus, cards, dialogs), `--r-xl` 16 (panels, sheets), `--r-full` | 4/5/6/8/10/11/12/14/16, `rounded-2xl` |
| Space | 4-point scale: 4, 8, 12, 16, 24; control padding `--px-sm` 8, `--px-md` 12, `--px-lg` 16 | `px-1.5/2/2.5/3/4`, `p-0/1/1.5/2/2.5/3/4` |
| Type | 12 (hint, chip), 14 (default, was `text-xs`/`text-sm` after the remap), 16 (heading), 18 (dialog title), 24 (screen). Delete `text-[11px]`, `[13px]`, `[15px]`. Serif for titles only | 12 sizes |
| Icon | `sm` 14, `md` 16, `lg` 20, `xl` 24 (empty states), stroke 2 everywhere (1.75 only if icons-unify decides it); one `<Icon size>` wrapper | 17 sizes, strokes 2.5 and 3 |
| Shadow | `--sh-pop` (popover, menu, select, hint), `--sh-sheet` (dialog, panel), none | 6 definitions |
| Surface | `--surface` (`#fffdf8` solid, no blur except `.float` on the canvas), `--surface-muted`, `--surface-ink` (tooltip) | `#fffdf8` in 28 places, `!bg-[#...]` overrides |
| z-index | `--z-canvas` 0, `--z-bar` 10, `--z-panel` 20, `--z-dialog` 40, `--z-pop` 50 (popover, select, menu), `--z-toast` 60, `--z-hint` 70 | 13 + 9 values |
| Focus | one ring: 2px `--accent` outline, offset 2px, inside for scrolling lists; inputs: border `color-mix(ink 40%)` plus ring 2px at 40%. Remove `ring-[3px] ring-ring/50` from the kit's `Button` and `Textarea` | three focus looks |
| Tones | `neutral`, `accent` (rust), `success`, `warning`, `danger`, `info`, each with `bg`, `fg`, `border`; replaces hard-coded `#3d683a`, `#8a5412`, `#4d7a4a`, `#f8eedc`, `#edf3ea` | |
| Dark theme | not used outside `components/ui` (`dark:` appears only in the kit). Remove the dead `dark:` classes during phase 1 | |

### 2.2 Components and API

```
Button     variant: primary | secondary | ghost | danger | link | dashed
           size: sm | md | lg     icon (square)   pressed   loading   asChild
           children: [Icon] label [Icon]
IconButton = Button icon; requires label (aria-label and hint)
Chip       tone  removable  onClick|selected  size: sm | md
Toggle     kind: switch | checkbox     label  description  (SwitchRow = Toggle + label layout)
Segmented  options  value  onChange  size  iconOnly  orientation  (multiple => ToggleChip group)
ChoiceCard options with title + description + leading (radio semantics)
Field      label  hint  error  required  layout: stacked | inline   (wraps every control; owns label, hint, error)
Input      size  leading icon  clearable  mono  invalid      Textarea: rows | grow
InlineText (GrowText) the frameless variant, same tokens
DateInput  one component, one compact layout (after the date branch merges)
Select     options  size: sm | md  quiet  placeholder        (<= 12 options, no search)
Combobox   options | async search  renderOption  groups  (Command in Popover; PersonPicker, PlacePicker, KindPicker, IconPicker are Combobox with a renderOption)
Menu       items: {icon, label, danger, onSelect}  trigger  (one item look, row height 36, 44 on touch; context menu = same, opened by right click)
Popover    size: sm 14rem | md 20rem | lg 28rem   padding: none | md
Dialog     size: sm 24rem | md 32rem | lg 48rem | wide min(1120px)   flush   title  description  footer
           Dialog.Footer puts actions right: [Button secondary Cancel] [Button primary]
Sheet/Panel side: left | right   width   resizable   header(title, controls)   (.panel and .side-sheet become one)
Tooltip    = Hints (global title -> hint); delete ui/tooltip.tsx
Toast      unchanged
Tabs       variant: pill | line      (Panel tabs, settings nav use it)
Row        leading  title  meta  trail  actions  density  selected  (CardRow renamed; ListRow, PersonRow, LegendRow, MenuItem are Row with a different leading)
Section    title  description  danger  collapsible (details) defaultOpen
Alert      tone  title  action (inline error, status, notice; replaces role=alert paragraphs)
EmptyState icon?  title  description  action
Spinner / Skeleton  line | block
```

### 2.3 What collapses into what

| Today | Becomes |
|---|---|
| `Button default` | `Button primary md` |
| `Button outline` | `Button secondary md` |
| `Button ghost`, `.bar-btn`, bare text buttons | `Button ghost` (bar-btn height 36 = md) |
| `.bar-btn.on` | `Button ghost pressed` (ink fill) or `primary` when it is an action |
| `.bar-btn border border-border` | `Button secondary` |
| `.bar-btn !h-7`, `!px-0` | `size="sm"`, `icon` |
| `Button danger`, `destructive`, `!bg-destructive` | `Button danger` (outline text) and `primary danger` through a `tone` prop on confirm only |
| `.add-btn` | `Button dashed sm` |
| Underlined text buttons (45) | `Button link` (one underline style, one size) |
| Remove / edit icon buttons (size-6/7/9) | `IconButton ghost sm` (28), shown on hover through one `Row actions` rule |
| Pill buttons (`rounded-full border`) | `Chip onClick` or `Button secondary sm` |
| `SwitchRow`, `Toggle`, native checkbox, role=checkbox rows | `Toggle` (switch for immediate settings, checkbox in lists and forms) |
| `Segmented`, quick-add, tokens, genogram-ties, chart-bars, map-chip-mode, Tabs as switch, language row | `Segmented` |
| link-panel `Chip`, story-ask chips, mail presets | `ToggleChip` (= `Chip selected`) |
| Choice cards (7 files), tell-screen cards, `plan-badge` | `ChoiceCard` |
| `Select` look `field` / `small` / `quiet` | `Select size md` / `sm` / `quiet` (3 looks are legitimate: form, dense row, inline) |
| Field-look popover triggers (6) + `PersonPopover` + `SearchDialog` + icon pickers + kind pickers | `Combobox` (one trigger look = `Select`) |
| `AddMenu`, `.menu-item`, popover lists | `Menu` |
| 15 `PopoverContent` size overrides | 3 sizes |
| 20 `DialogContent` overrides | 4 sizes + `flush` |
| `.panel`, `.float.side-sheet`, `chronicle`, assistant aside | `Panel side=` |
| `inputClass`, `Input`, 35 raw inputs | `Input` |
| `textareaClass`, kit `Textarea` | `Textarea` (one look) |
| 34 inline labels, 4 text-sm labels, `Field` | `Field` |
| `role=alert` paragraphs (52), boxed errors | `Alert tone` or `Field error` |
| 30 empty-line paragraphs | `EmptyState` |
| 14 `<details>` | `Section collapsible` |
| local `Card`, `Chip`, `Head`, `Row` in `ai-overview.tsx` | kit `Section`, `Chip tone`, `Row` |
| `ui/tooltip.tsx`, `ui/input-group.tsx`, `ui/alert.tsx` (shadcn leftovers) | delete or replace |

### 2.4 Legitimate exceptions (stay outside the kit)

1. The chart canvas: `.pcard` person cards (64 rules), `.tie` lines, `.world`, `.tool` handles, `.union`, `.line`, legend glyphs.
2. The map: `map-*` classes (156 rules), timeline, chronicle layers, Leaflet hooks.
3. The genogram glyphs (`genogram-icons`, `.geno-*` drawing parts; its rows and dialogs do move to the kit).
4. The BlockNote editor and `page-editor` inline content (`.bn-*`, `tag-chip`, `mention-chip`).
5. The assistant composer (`ai-elements/*`) keeps its own layout but uses kit `Button`, `IconButton`, `Popover`.
6. `assistant-entry` gradient button (one `variant="brand"`, kept private) and `tell-screen` giant buttons (`size="xl"` for the relative-facing screen only).
7. Photo stage and tag boxes (`.tagbox`).
8. Landing (`landing/`) has its own system.

## 3. Migration plan

Rules for every phase: no new feature, one PR, one family of components, screenshots before and after. Order is by visible impact over risk.

### Phase 0: before anything (0.5 day)
- Merge the four running branches first (pages UX, icons-unify, field underlines and compact date, and the rest).
- Re-run `node scripts/ui-inventory.mjs`, commit the new `docs/ui-inventory.json` as the baseline.
- Build the **kit gallery** (see 3.1) and its screenshot test against the current look, so later phases show only intended diffs.

### Phase 1: tokens, Button, IconButton, Chip (M, 2 to 3 days, highest impact)
Files: new `app/tokens.css`; `ui/button.tsx`, `ui/icon-button.tsx`, new `ui/chip.tsx`; then a mechanical codemod of the 318 raw buttons: the 90 `.bar-btn` first (same 36px, same radius to 8, so almost no visible change), then text links, `.add-btn`, remove icons. Touches about 77 files, small edits each.
Risk: medium (volume), visual diff low. Change `Button` radius to `--r-md` 8 so bar-btn and Button match; kills the Merge/Cancel mismatch at once.
Delete `.bar-btn` rules except the assistant entry after the codemod; delete the `!`-overrides.

### Phase 2: Field, Input, Textarea, Select, DateInput, Toggle (M, 2 days)
Files: `ui/field.tsx` (add error, layout), `ui/input.tsx`, `ui/textarea.tsx`, `ui/select.tsx`, `ui/section.tsx` (`Toggle`), 34 inline labels, 35 raw inputs, the 6 field-look triggers, `ai-overview.tsx` toggle, native checkboxes. Date input only after the date branch has merged.
Risk: low to medium; forms are covered by `settings-layout.mjs`, `date-format.mjs`, `settings-ai.mjs`.

### Phase 3: Row, Section, Tabs, Segmented, ChoiceCard, EmptyState (M, 3 days)
Files: `ui/card-row.tsx` (keep `.crow`, rename exports with aliases), new `ui/segmented.tsx`, `ui/choice-card.tsx`, `ui/empty-state.tsx`, `ui/section.tsx` (collapsible); migrate the 15 choice controls, 14 `<details>`, 30 empty lines, headings (69 to 4 looks), `ai-overview` local components, `person-details` rows.
Risk: medium (person-details and pages files are under other branches; do them last).

### Phase 4: overlays: Dialog, Popover, Menu, Combobox, Panel, Tooltip (L, 4 to 5 days, highest risk)
Files: `ui/dialog.tsx` (sizes, footer, title), `ui/popover.tsx` (sizes), new `ui/menu.tsx`, `ui/combobox.tsx` (person, place, kind, icon pickers), `ui/panel.tsx` (merges `.panel` and `.float.side-sheet`), `graph-canvas.tsx` context menu to Radix `Menu`, `link-panel.tsx`, `map-place-card.tsx`, `marker-list.tsx` hand-built overlays, `ui/tooltip.tsx` removed, z-index token. 20 dialogs, 15 popovers, 6 panels.
Risk: high (focus, Escape, outside click, dock offset `--dock-w`, phone sheet); covered by `dialog-controls.mjs`, `toast-placement.mjs`, `assistant-dock.mjs`, `layout.mjs`, `width-914.mjs`. Do one overlay type per PR.

### Phase 5: cleanup (S, 1 day)
Delete the three dead classes, `!important` rules the kit no longer needs (target 46 to under 15), `ui/input-group.tsx`, `ui/alert.tsx` if unused, dead `dark:` classes, the old `.pick`, `.menu-item`, `.add-btn`, `.bar-btn`. Re-run the inventory: target numbers in 3.3.

### 3.1 Avoiding visual regressions
- **Kit gallery**: a dev-only route `app/dev/kit/page.tsx` (404 outside `NODE_ENV !== 'production'` or `FOLKBRANCH_KIT=1`), light theme, listing every kit component in every variant, size and state (default, hover via `data-force-hover`, focus, disabled, loading, selected, invalid), grouped by job; open overlays rendered inline with `defaultOpen`.
- **UI test** `tests/ui/kit-gallery.mjs`, registered in `scripts/ui-check.mjs`: opens the gallery at 914 and 390 widths with the existing `open()` helper from `tests/ui/lib.mjs`, takes full-page screenshots into `ui-shots`, and compares against `tests/ui/baselines/kit-<width>.png` with a pixel diff budget; also reads computed styles (height, radius, font size, icon size) of every `[data-kit]` element and asserts they are on the token scales, like `tests/ui/dialog-controls.mjs` does for corner controls.
- Update baselines only in the PR that means to change the look.
- Each phase PR shows before and after screenshots of the screens in `tests/ui/*.mjs` that it touches (settings, merge, confirm, person panel, genogram, print, import, link panel).

### 3.2 Lint and tests to stop new one-offs
- ESLint `no-restricted-syntax` outside `components/ui/**`: `JSXOpeningElement[name.name='button']`, `'select'`, `'textarea'`, `'details'`; `<input>` except `type=file|checkbox|radio|search` until the kit has them; message "use the kit". Use the existing `eslint-suppressions.json` mechanism (`npx eslint --suppress-all`) so today's 318 are recorded and only new ones fail; `--prune-suppressions` after each phase makes the count only go down.
- `no-restricted-syntax` on `className` string literals matching `bg-\[#`, `text-\[#`, `rounded-\[`, `text-\[\d+px\]`, `z-\[`, `!(h|px|min)-` (same suppression approach).
- `tests/kit-families.test.ts` (same style as `tests/dialog-controls.test.ts`): parses `app/globals.css`, takes the class prefixes, fails when a prefix is not in an allow list (`kit.json`: kit families plus the exceptions in 2.4). A new `.something-btn` fails until someone puts it in the kit or the exception list with a reason.
- `tests/ui-inventory.test.ts`: runs the inventory script `--json` and fails when raw buttons outside `components/ui`, distinct looks or `!important` count increase over the committed baseline.

### 3.3 Targets after phase 5

| Metric | Now | Target |
|---|---|---|
| Raw `<button>` outside kit | 318 | under 40 (chart and map internals) |
| Button looks | 15 + overrides | 6 variants x 3 sizes |
| Choice controls | about 15 | 3 |
| Switch / checkbox looks | 5 | 1 component, 2 kinds |
| Picker implementations | 13 | 3 (`Select`, `Combobox`, `Menu`) |
| Popover width/padding combos | 15 | 3 |
| Dialog widths | 10 | 4 |
| Radii | 17 (CSS) / 9 | 5 |
| Heights | 31 | 3 (+ compact 32 icon) |
| Icon sizes | 17 | 4 |
| `!important` in CSS | 46 | under 15 |
| `globals.css` lines | 1009 | about 700 |

### 3.4 What must stay stable for the branches that merge first
- Class names the UI tests select on: `.crow*`, `.dlg-ctl` / `[data-dlg-control]`, `.toast*`, `.panel`, `.panel-tabs`, `.bar-btn` (until phase 1 changes the tests with it), `[data-card-row]`, `[data-link-panel]`, `[data-page-title]`, `[data-date-format]`, `.map-*`, `.pcard`.
- Exports others import: `Button`, `buttonVariants`, `DialogControl`, `CardRow*`, `Select` (`look` prop), `Field`, `Input`, `inputClass`, `textareaClass`, `SwitchRow`, `Section`, `PersonRow`. Phases add new names and keep the old ones as aliases until the last PR of that phase.
- Files other branches edit: `person-pages.tsx`, `page-tree.tsx`, `page-editor.tsx` (pages UX); icon imports everywhere and `ui/icon-button.tsx` (icons-unify; its icon size scale is the one in 2.1, agree before phase 1); `person-fields.tsx`, `person-details.tsx`, `ui/date-input.tsx`, `.inline-input` and `.grow-text` CSS (field underlines, compact date). Migrate these last, after those merges.

## 4. The 15 most visible inconsistencies today

1. **Two button systems.** Settings uses `Button` (10px radius, outline); dialogs, panels and charts use `.bar-btn` (8px radius, no border unless added). `settings/account.tsx:71` vs `person-panel` and `chart-bars.tsx:76`.
2. **Primary and Cancel from different families in one dialog.** `merge-dialog.tsx:81-82` (`Button` + `bar-btn border`), `confirm-dialog.tsx:14-15` (`bar-btn` + `bar-btn on !bg-destructive`), `setup-guide.tsx:61/78` (`add-btn` and `bar-btn border`).
3. **Two switches.** `SwitchRow` is 36x20 ink; `ai-overview.tsx:323` is 38x22 green. Native checkboxes (`cloud-speech.tsx:105`) and custom check rows (`map-layers.tsx:63`) look different again.
4. **Choose-one controls.** A grey track with a white thumb (`person-fields.tsx:179`), a bordered track with an ink thumb (`genogram-ties.tsx:278`), outlined pills (`link-panel.tsx:76`), cards (`import-dialog.tsx:296`, `cloud-speech.tsx:75`), icon column (`chart-bars.tsx:248`): same job, five faces.
5. **Things that look like a select but are not.** Person pickers in `access.tsx:42`, `account.tsx:62`, `story-requests.tsx:46`, `chart-view-menu.tsx:54` look like `Select` but open a search popover; `Select` itself has three looks.
6. **Text links.** 45 underlined buttons in 7 styles; the AI settings use a rust medium-weight link without underline (`ai-overview.tsx:255-284`).
7. **Remove and edit icons.** 24, 28, 36px targets, hover red or grey, hidden until hover in some lists (`photo-dialog.tsx:175`, `review-panel.tsx:47`) and always visible in others (`person-details.tsx:144`).
8. **Dialog frames.** Ten widths, titles at 18px, 20px (`feature-tour.tsx:13`) or default (`person-avatar.tsx:39`), padding 24, 16 or 0, a close button sometimes replaced by hand.
9. **Floating surfaces.** Popover 8px radius with a plain shadow, select list 12px with blur, dialog 10px, panel 14px, tooltips two kinds (`Hints` vs `ui/tooltip.tsx`).
10. **Menu rows.** `.menu-item` (graph context menu), `min-h-9` rows in the person menu, `min-h-10` rows in the view menu, `min-h-8` in the page tree: four heights and two paddings for the same "menu item".
11. **Text fields.** `Input` is h-9 `rounded-lg`; the kit `Textarea` is `rounded-md` transparent with a thick ring; raw `h-8` inputs in markers and the page tree; frameless inline fields in the person card.
12. **Labels, hints and errors.** 34 inline labels, 14 `Field`s, 4 larger labels; errors in 8 sizes and boxes; no shared place for the hint.
13. **Headings and accordions.** 26 heading looks (serif or sans, 12 to 18px); 14 `<details>` whose summaries are headings in some places and links in others.
14. **Side panels.** The person panel opens on the right (480px, 14px), History and Review on the left (26rem or 24rem, 12px, `top-[60px]`), the chronicle, legend and assistant each different; resize edge on only some.
15. **Empty states and icons.** 30 one-off "No X yet" lines in 5 text styles; 17 icon sizes (11 to 28) with stroke 3 and 2.5 in a few places.

## 5. Running the inventory

```
node scripts/ui-inventory.mjs             tables, and writes docs/ui-inventory.json
node scripts/ui-inventory.mjs --no-write  tables only
node scripts/ui-inventory.mjs --json      JSON to stdout
```

The table is sorted by the number of distinct looks per job. Jobs are matched from tag, role and class names, so the counts are a lower bound; the lists above were checked by reading the files.

## 6. Phases 0 and 1: what is in the code

- **Tokens**: `app/globals.css` (`:root`, one block) and `lib/ui-tokens.ts`: radius `--r-sm/md/lg/xl/full` (Tailwind `rounded-chip/control/surface/panel`), control heights `--h-xs/sm/md/lg` = 28/32/36/44 (on a coarse pointer xs, sm and md become 44), icons 14/16/20/24 with stroke 2, shadows `--sh-pop` and `--sh-sheet`, layers `--z-*`, one focus ring (`--focus-w`, `--focus-offset`, `--focus-color`). The plan's 36 px "md" and a 32 px "sm" both exist because the settings screens use both.
- **Components**: `ui/button.tsx` (variants primary, secondary, ghost, danger, bar, pill, dashed, link; sizes xs to lg; `icon`, `on`, `tone`, `leading`, `trailing`, `loading`, `asChild`), `ui/icon-button.tsx` (`IconButton`, required `aria-label`, `tone`, `reveal`), `ui/chip.tsx` (`Chip`: status tones, choice chip, removable).
- **Focus**: one outline for everything that takes focus; no ring shadow, fill or border change. `data-force-focus` draws it without focus (gallery).
- **Gallery**: `/dev/kit` (404 in a production build unless `KIT_GALLERY=1`; `tests/ui/serve.mjs` sets it), `tests/ui/kit-gallery.mjs`.
- **Left for later phases**: `person-pages`, `page-*`, `person-fields`, `person-details`, `ui/date-input`, icon files (other branches); choice cards, segmented controls, switches, menus, field-look triggers, text-field inputs, `Select` small/quiet 44 px hit area (phases 2 to 4); the private families of the chart and the map.

## 7. Save indicator

Research (Dec 2026, vendor help pages and UX write-ups): (1) Google Docs puts a cloud-with-check right of the title; while typing it swaps to a sync icon and "Saving…", then "Saved to Drive" fades after a few seconds, leaving the cloud; offline is a cloud with a slash. (2) Notion shows "Saving…" then "Saved" text in the top bar and a sync status that confirms when offline edits went up. (3) Figma puts a small toolbar icon for "trying to save" and one for "offline" with a tooltip; a blue banner appears only when a file has unsynced offline changes. (4) Apple's HIG: progress indicators are transient and keep moving (a still one reads as frozen); when a process stalls, say what is wrong and what to do. (5) SaaS autosave write-ups: show the state continuously in one stable place near the title, say it in words not only colour, and "saved" must mean the server has it, not a local buffer. (6) Accessible patterns: `role="status"` with `aria-live="polite"` for saving and saved, `role="alert"` only for failures, the live region present from the first render with only its text changing, honour `prefers-reduced-motion`, never rely on colour or motion alone. (7) Cap micro-animations (a second or less); nothing critical waits behind one. (8) The saved confirmation stays a few seconds; the resting state is a quiet icon, never an alarming check.

Decision: the slot is a status, never a button, unless the person can act.
- **Resting**: a faint `cloud-check` (tooltip "All changes saved"), no words. **Saving** (only after 300 ms, so a quick save never flickers): `cloud-upload` with the arrow rising into the cloud, 1.3 s loop, the words "Saving…". **Saved**: the icon becomes `cloud-check` in the success colour, the check is drawn on (`stroke-dashoffset`, 0.5 s), "Saved" for 2.5 s, then it settles to rest. A new save interrupts the hold. **Offline**: `cloud-off` with "Offline · N" and the full sentence as tooltip and for screen readers. Server restarting and waiting-for-update use the same box and stay non-interactive.
- **Real buttons** only for what can be acted on: `Retry` (stalled), `Resolve` (refused or conflicting changes; opens the panel with Keep mine, Discard and Recovery) and `Sign in`. Small secondary `Button` with a Lucide icon and the label; the label hides in the compact and phone bars, the name stays.
- The icon sits in a fixed 20 px box, so nothing moves when the state changes; the words unfold from a `0fr` grid column. Motion is CSS only, inside `@media (prefers-reduced-motion: no-preference)`; with reduced motion the icons are the same and static. Entry of a new icon uses `@starting-style`.
- One `role="status"` `aria-live="polite"` region holds the screen-reader text (not every quick save is announced: waiting, trouble and recovery are). Timing lives in `lib/sync/indicator.ts` (tested with fake timers in `tests/sync-indicator.test.ts`); the browser check is `tests/ui/save-indicator.mjs`.
