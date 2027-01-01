# Family layout

Where every card and line of the chart stands. Import from `@/lib/graph/layout` (or this folder's `index.ts`); the other
files are internal.

| File | Stage |
|---|---|
| `family.ts` | `layoutFamily`: the stages below, and which of two orders of the rows is drawn |
| `blocks.ts` | partners joined into blocks, kept in order and apart |
| `generations.ts` | the row of every block |
| `rows.ts` | who stands where in each row (dagre first, then `../order.ts`); the last order found |
| `columns.ts` | the x of every block: between parents and children, hand-placed cards, straight lines |
| `grid.ts` | the page's rows, and the height of each gap from its bars (`../tracks.ts`) |
| `unions.ts` | marriage lines |
| `lines.ts` | parents-to-children lines |
| `cache.ts` | the layouts kept between calls (`chartLayout`, `findOrder`, `layoutAside`) |
| `spacing.ts` | the chart's measures and the shared shapes |

`tests/layout.test.ts`, `tests/layout-quality.test.ts` and `tests/stress-family.test.ts` hold its behaviour.
