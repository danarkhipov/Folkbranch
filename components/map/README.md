# The family map

The map of where people lived, year by year, with its chronicle. Screens load it through `load-map.ts` (the one entry:
a second `import()` of the view would make another chunk that offline preparation does not hold); the view is
`map-view.tsx`, and its pure logic is in `lib/map/` and `lib/chronicle*.ts`.

| Files | What |
|---|---|
| `map-view.tsx`, `use-map-*.ts` | the screen, one hook a concern: the Leaflet map, the clock driving it, following, the place card, the chronicle beside it |
| `map-people*.ts`, `map-trail*.ts`, `map-canvas.ts` | what is drawn on it, frame by frame (`map-people.ts` and `map-trails.ts` are the entries) |
| `map-atlas*`, `map-chronicle*` | the offline land and city names, and the chronicle's areas; each has a worker |
| `map-timeline-bar.tsx`, `map-layers.tsx`, `map-place-card.tsx`, `map-follow*` | controls and cards |
| `chronicle-*.tsx` | a chronicle entry: its card, page and editor |

Browser checks: `pnpm verify --only ui --ui map,chronicle` (the names are in `tests/ui/checks.mjs`).
