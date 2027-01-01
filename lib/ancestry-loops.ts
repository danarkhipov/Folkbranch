// Which parent links of a file would make someone their own ancestor. Pure: the import preview names them and the
// import leaves them out, by this one rule. Links are taken in order, as the import makes them.

export interface ParentLink { parent: string; child: string }
/** A link that is not made, and the line from the child down to the parent that it would have closed. */
export interface Loop extends ParentLink { through: string[] }

type Edges = Map<string, string[]>
const add = (edges: Edges, l: ParentLink) => { const own = edges.get(l.parent); if (own) own.push(l.child); else edges.set(l.parent, [l.child]) }

/** Tarjan's strongly connected parts, without recursion: only a link inside one of them can close a loop. */
function parts(edges: Edges): Map<string, number> {
  const seen = new Map<string, number>(), low = new Map<string, number>(), part = new Map<string, number>()
  const open: string[] = []
  let count = 0
  for (const root of edges.keys()) {
    if (seen.has(root)) continue
    const work: [string, number][] = [[root, 0]]
    while (work.length) {
      const frame = work[work.length - 1], [at, i] = frame
      if (!i && !seen.has(at)) { low.set(at, seen.size); seen.set(at, seen.size); open.push(at) }
      const next = edges.get(at)?.[i]
      if (next !== undefined) {
        frame[1]++
        if (!seen.has(next)) work.push([next, 0])
        else if (!part.has(next)) low.set(at, Math.min(low.get(at)!, seen.get(next)!))
        continue
      }
      work.pop()
      const up = work[work.length - 1]?.[0]
      if (up !== undefined) low.set(up, Math.min(low.get(up)!, low.get(at)!))
      if (low.get(at) !== seen.get(at)) continue
      for (let last = ''; last !== at;) { last = open.pop()!; part.set(last, count) }
      count++
    }
  }
  return part
}

/** The way from `from` down to `to` by the links already made, or null. */
function way(edges: Edges, part: Map<string, number>, from: string, to: string): string[] | null {
  const before = new Map<string, string>([[from, '']])
  const queue = [from]
  for (let i = 0; i < queue.length; i++) {
    const at = queue[i]
    if (at === to) {
      const path = [to]
      while (path[0] !== from) path.unshift(before.get(path[0])!)
      return path
    }
    for (const next of edges.get(at) ?? []) if (!before.has(next) && part.get(next) === part.get(from)) { before.set(next, at); queue.push(next) }
  }
  return null
}

/** `existing` are links already in the archive (they stay as they are); `links` are the file's, in the file's order. */
export function findLoops(links: ParentLink[], existing: ParentLink[] = []): Loop[] {
  const all: Edges = new Map()
  for (const l of [...existing, ...links]) add(all, l)
  const part = parts(all)
  const made: Edges = new Map()
  for (const l of existing) add(made, l)
  const done = new Set<string>()
  const loops: Loop[] = []
  for (const l of links) {
    const key = JSON.stringify([l.parent, l.child])
    if (done.has(key)) continue
    done.add(key)
    const through = l.parent === l.child ? [l.child] : part.get(l.parent) === part.get(l.child) ? way(made, part, l.child, l.parent) : null
    if (through) loops.push({ parent: l.parent, child: l.child, through })
    else add(made, l)
  }
  return loops
}
