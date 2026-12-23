// Pictures of one family in every line style at four widths, drawn as the screen draws them (the widths, halo, dot and
// end slashes of lib/graph/edge-paths.ts), to look for holes and lines run together:
//   node --disable-warning=ExperimentalWarning --import ./scripts/ts-register.mjs scripts/chart-lines-styles.ts <out-dir>
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { AVATAR_CY, layoutFamily } from '../lib/graph/layout'
import { scaleDash, type LineKind } from '../lib/graph/edge-paths'
import { endMarks, LINE_DASH } from '../lib/legend-symbols'
import type { Graph } from '../lib/types'
import { manyMarriages } from '../tests/chart-lines-fixtures'

const out = path.resolve(process.argv[2] ?? 'chart-lines-styles')
mkdirSync(out, { recursive: true })

/** The family, with an adopted child and a divorce, so dashes and slashes show too. */
function family(): Graph {
  const g = manyMarriages()
  return {
    ...g,
    parentChild: g.parentChild.map((l) => (l.childId === 'b1' ? { ...l, kind: 'adopted' } : l)),
    unions: g.unions.map((u) => (u.aId === 'ivan' && u.bId === 'w1' ? { ...u, endKind: 'divorced', endDate: '1930' } : u)),
  } as Graph
}

function draw(lines: LineKind, lineWidth: number, marriage: 'single' | 'double') {
  const g = family()
  const l = layoutFamily(g, { style: { lines, lineWidth, marriage } })
  const s = l.style
  const pad = 40, { x, y, w, h } = l.bounds
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x - pad} ${y - pad} ${w + 2 * pad} ${h + 2 * pad}" width="${Math.round(w + 2 * pad)}" height="${Math.round(h + 2 * pad)}"><rect x="${x - pad}" y="${y - pad}" width="${w + 2 * pad}" height="${h + 2 * pad}" fill="#fbf8f1"/>`
  svg += `<text x="${x}" y="${y - 12}" font-family="sans-serif" font-size="22" fill="#2b2620">${lines} · ${lineWidth}px · ${marriage}</text>`
  for (const [, edges] of Map.groupBy(l.edges, (e) => e.familyKey)) {
    svg += `<path d="${edges.map((e) => e.path).join('')}" fill="none" stroke="#fbf8f1" stroke-width="${s.halo}"/>`
    for (const e of edges) {
      const dash = scaleDash(LINE_DASH[e.style], s)
      svg += `<path d="${e.path}" fill="none" stroke="#8a8172" stroke-width="${s.lineWidth}" stroke-linejoin="round" stroke-linecap="round"${dash ? ` stroke-dasharray="${dash.join(' ')}"` : ''}/>`
    }
  }
  for (const u of l.unions) {
    svg += `<path d="${u.path}" fill="none" stroke="#a79d88" stroke-width="${s.unionWidth}" stroke-linejoin="round" stroke-linecap="round"/>`
    if (u.union.endKind === 'divorced') svg += `<path d="${endMarks(...u.endAt, 2, s.endMarkScale)}" stroke="#2b2620" stroke-width="${s.endMarkWidth}" stroke-linecap="round"/>`
    svg += `<circle cx="${u.x}" cy="${u.y}" r="${s.dotR}" fill="#2b2620" stroke="#fbf8f1" stroke-width="${s.dotRing}"/>`
  }
  for (const c of l.cards.values()) svg += `<circle cx="${c.x}" cy="${c.y + AVATAR_CY}" r="30" fill="#e7dfcd" stroke="#fffdf8" stroke-width="3"/><text x="${c.x}" y="${c.y + AVATAR_CY + 50}" font-family="sans-serif" font-size="15" text-anchor="middle" fill="#2b2620">${c.id}</text>`
  return `${svg}</svg>`
}

for (const lines of ['square', 'rounded', 'smooth'] as const) for (const w of [1, 1.5, 2.2, 3]) for (const m of ['single', 'double'] as const) {
  if (m === 'double' && w !== 1.5 && w !== 3) continue
  writeFileSync(path.join(out, `${lines}-${w}-${m}.svg`), draw(lines, w, m))
}
