// The straightness numbers of the chart's lines on a set of families, as JSON and as a table, with a picture of each
// chart where every jog is ringed in red. Run it before and after a change to lib/graph and compare:
//   node --disable-warning=ExperimentalWarning --import ./scripts/ts-register.mjs scripts/chart-lines-metrics.ts <out-dir> [style]
// [style] is a line style for the pictures (square, rounded, smooth); the numbers do not depend on it.
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { AVATAR_CY, CARD_W, layoutFamily, type Layout } from '../lib/graph/layout'
import type { Graph } from '../lib/types'
import { cousinMarriage, manyMarriages, variedFamily } from '../tests/chart-lines-fixtures'
import { measure, vertices } from '../tests/chart-lines-metrics'
import { bigDemoGraph, bushyFamily, smallDemoGraph } from '../tests/layout-metrics'
import { randomFamily } from '../tests/layout-quality'

const out = path.resolve(process.argv[2] ?? 'chart-lines-out')
const style = process.argv[3]
mkdirSync(out, { recursive: true })

export const CASES: [string, () => Graph, number][] = [
  ['demo-sokolov-82', bigDemoGraph, 5],
  ['demo-old-27', smallDemoGraph, 5],
  ['many-marriages', manyMarriages, 5],
  ['cousin-marriage', cousinMarriage, 5],
  ['varied-40', () => variedFamily(11, 40), 5],
  ['varied-200', () => variedFamily(22, 200), 3],
  ['varied-200-remarry', () => variedFamily(23, 200, { remarry: 0.35, maxKids: 7 }), 3],
  ['varied-200-one-parent', () => variedFamily(24, 200, { oneParent: 0.35, adopted: 0.2 }), 3],
  ['varied-1000', () => variedFamily(33, 1000), 3],
  ['random-600', () => randomFamily(6, 600), 3],
  ['bushy-5gen', () => bushyFamily(5), 3],
]

function svgOf(l: Layout, g: Graph) {
  const pad = 60
  const { x, y, w, h } = l.bounds
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x - pad} ${y - pad} ${w + 2 * pad} ${h + 2 * pad}" width="${Math.round(w + 2 * pad)}" height="${Math.round(h + 2 * pad)}"><rect x="${x - pad}" y="${y - pad}" width="${w + 2 * pad}" height="${h + 2 * pad}" fill="#fbf8f1"/>`
  s += '<g fill="none" stroke="#8a8172" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round">'
  for (const e of l.edges) s += `<path d="${e.path}"${e.style !== 'solid' ? ' stroke-dasharray="8 5"' : ''}/>`
  s += '</g><g fill="none" stroke="#a79d88" stroke-width="2.5">'
  for (const u of l.unions) s += `<path d="${u.path}"/>`
  s += '</g>'
  for (const u of l.unions) s += `<circle cx="${u.x}" cy="${u.y}" r="5" fill="#2b2620" stroke="#fbf8f1" stroke-width="2"/>`
  const names = new Map(g.persons.map((p) => [p.id, p.givenName]))
  for (const c of l.cards.values()) s += `<circle cx="${c.x}" cy="${c.y + AVATAR_CY}" r="30" fill="#e7dfcd" stroke="#fffdf8" stroke-width="3"/><text x="${c.x}" y="${c.y + AVATAR_CY + 50}" font-family="sans-serif" font-size="15" text-anchor="middle" fill="#2b2620">${names.get(c.id) ?? ''}</text>`
  // Ring each jog: a family whose children stand off the dot by less than a card, and every short sideways step.
  const marks: [number, number][] = []
  for (const members of Map.groupBy(l.edges, (e) => e.group).values()) {
    const vs = vertices(members[0].shared)
    const trunk = vs.slice(0, vs.length - 2)
    const [tx, ty] = trunk.at(-1)!
    const xs = members.map((e) => l.cards.get(e.childId)!.x)
    const off = Math.abs((Math.min(...xs) + Math.max(...xs)) / 2 - tx)
    if (off > 0.5 && off < CARD_W) marks.push([tx, ty])
    else if (xs.length > 1) for (const x of xs) if (Math.abs(x - tx) > 0.5 && Math.abs(x - tx) < CARD_W / 2) marks.push([x, ty])
    for (let i = 1; i + 2 < trunk.length; i++) if (trunk[i][1] === trunk[i + 1][1] && Math.abs(trunk[i][0] - trunk[i + 1][0]) > 0.5 && Math.abs(trunk[i][0] - trunk[i + 1][0]) < CARD_W) marks.push([(trunk[i][0] + trunk[i + 1][0]) / 2, trunk[i][1]])
  }
  for (const [mx, my] of marks) s += `<circle cx="${mx}" cy="${my}" r="22" fill="none" stroke="#d12f1f" stroke-width="4" opacity=".8"/>`
  return `${s}</svg>`
}

const results: Record<string, ReturnType<typeof measure>['metrics']> = {}
for (const [name, make, runs] of CASES) {
  const g = make()
  const { layout, metrics } = measure(g, style ? ({ style: { lines: style } } as never) : {}, runs)
  results[name] = metrics
  writeFileSync(path.join(out, `${name}.svg`), svgOf(style ? layoutFamily(g, { style: { lines: style } } as never) : layout, g))
  console.log(name, JSON.stringify(metrics))
}
writeFileSync(path.join(out, 'metrics.json'), JSON.stringify(results, null, 1))
const cols = ['people', 'jogs', 'centeredPct', 'singleCenteredPct', 'multiCenteredPct', 'farOff', 'meanOffsetPx', 'bendsPerLink', 'crossings', 'widthPx', 'layoutMs'] as const
writeFileSync(path.join(out, 'table.md'), [`| tree | ${cols.join(' | ')} |`, `|---|${cols.map(() => '---').join('|')}|`, ...Object.entries(results).map(([n, m]) => `| ${n} | ${cols.map((c) => m[c]).join(' | ')} |`)].join('\n') + '\n')
