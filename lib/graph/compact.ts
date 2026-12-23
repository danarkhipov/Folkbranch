import type { OrderEdge, OrderNode } from './order'

// In a consistent component every child can be exactly one row below the parents.
// Preserve the time-based ranks if a loop imposes incompatible distances.
export function closeGenerations(rank: Map<string, number>, links: [string, string][]) {
  const next = new Map<string, [string, number][]>()
  for (const [a, b] of links) {
    if (!next.has(a)) next.set(a, [])
    if (!next.has(b)) next.set(b, [])
    next.get(a)!.push([b, 1])
    next.get(b)!.push([a, -1])
  }
  const seen = new Map<string, number>()
  for (const root of next.keys()) {
    if (seen.has(root)) continue
    const part = [root]
    seen.set(root, 0)
    let valid = true
    for (const k of part) for (const [v, delta] of next.get(k)!) {
      const y = seen.get(k)! + delta
      if (!seen.has(v)) { seen.set(v, y); part.push(v) }
      else if (seen.get(v) !== y) valid = false
    }
    if (!valid) continue
    const shifts = part.map(k => rank.get(k)! - seen.get(k)!).sort((a, b) => a - b)
    const shift = Math.max(shifts[Math.floor(part.length / 2)], -Math.min(...part.map(k => seen.get(k)!)))
    for (const k of part) rank.set(k, seen.get(k)! + shift)
  }
  const used = new Map([...new Set(rank.values())].sort((a,b) => a-b).map((r,i) => [r,i]))
  for (const [k,r] of rank) rank.set(k, used.get(r)!)
}

// Two distinct sources must appear in the same order as their endpoints.
// Propagate comparisons across rows and by transitivity within each row.
// Bound the search and leave the original heuristic intact on failure.
export function planarOrder(rows: OrderNode[][], edges: OrderEdge[]) {
  const blocks = rows.flat(), n = blocks.length
  if (n > 120 || rows.some(r => r.length > 36)) return
  const owner = new Map<string, number>(), slot = new Map<string, number>()
  blocks.forEach((b,i) => b.slots.forEach((s,j) => { owner.set(s,i); slot.set(s,j) }))
  const groups = rows.map(row => row.map(b => owner.get(b.slots[0])!))
  const siblings: number[][] = []
  for (const row of groups) for (const i of row) siblings[i] = row
  const links = new Map<number, number[]>(), fixed: number[] = []
  const rev = (p:number) => (p%n)*n + Math.floor(p/n)
  const imply = (a:number,b:number) => {
    if (!links.has(a)) links.set(a, [])
    links.get(a)!.push(b)
  }
  const port = (ids:string[]) => [owner.get(ids[0])!, ids.reduce((v,s) => v+slot.get(s)!,0)/ids.length]
  for (const layer of Map.groupBy(edges,e => e.rank).values()) {
    if (layer.some(e => e.up.some(s => owner.get(s) !== owner.get(e.up[0])))) return
    for (const [i,a] of layer.entries()) for (const b of layer.slice(i+1)) {
      const [u,x] = port(a.up), [v,y] = port(b.up), [p,s] = port([a.down]), [q,t] = port([b.down])
      if (u===v && x===y) continue
      const top = u*n+v, bottom = p*n+q
      if (u===v && p===q) { if ((x-y)*(s-t)<0) return }
      else if (u===v) fixed.push(x<y ? bottom : rev(bottom))
      else if (p===q) fixed.push(s<t ? top : rev(top))
      else for (const [l,r] of [[top,bottom],[rev(top),rev(bottom)]]) { imply(l,r); imply(r,l) }
    }
  }
  const state = new Int8Array(n*n), trail: number[] = []
  function force(pair:number) {
    const queue = [pair]
    for (const k of queue) {
      if (state[k]<0) return false
      if (state[k]) continue
      state[k]=1; state[rev(k)]=-1; trail.push(k)
      const a=Math.floor(k/n), b=k%n
      for (const c of siblings[a]) {
        if (state[c*n+a]>0 && !state[c*n+b]) queue.push(c*n+b)
        if (state[b*n+c]>0 && !state[a*n+c]) queue.push(a*n+c)
      }
      for (const v of links.get(k) ?? []) queue.push(v)
    }
    return true
  }
  if (!fixed.every(force)) return
  const pairs = groups.flatMap(row => row.flatMap((a,i) => row.slice(i+1).map(b => a*n+b)))
  let budget = 2500
  function search(i:number): boolean {
    while (i<pairs.length && state[pairs[i]]) i++
    if (i===pairs.length) return true
    if (--budget<0) return false
    const mark = trail.length
    for (const k of [pairs[i],rev(pairs[i])]) {
      if (force(k) && search(i+1)) return true
      while (trail.length>mark) { const v=trail.pop()!; state[v]=state[rev(v)]=0 }
    }
    return false
  }
  if (search(0)) for (const row of rows) row.sort((a,b) => -state[owner.get(a.slots[0])!*n+owner.get(b.slots[0])!])
}

import type { AlignBlock } from './align'

// Minimise the sum of horizontal distances subject to row spacing. A cut
// selects blocks to move right together. Tight gaps forbid separating in
// the wrong direction. Stop at the next tight gap or vertical alignment.
export function shorten(rows: AlignBlock[][], edges: OrderEdge[], offsets: Map<string, number>, gap: number) {
  const blocks = rows.flat(), n = blocks.length
  if (n > 120) return
  const index = new Map<string, number>()
  blocks.forEach((b,i) => b.slots.forEach(s => index.set(s,i)))
  const costs: [number,number,number,number][] = []
  const counts = Map.groupBy(edges,e => e.up.join('|'))
  for (const e of edges) {
    const a = index.get(e.up[0])!
    if (e.up.some(s => index.get(s)!==a)) return
    const offset = e.up.reduce((sum,s) => sum+offsets.get(s)!,0)/e.up.length
    costs.push([a,index.get(e.down)!,offset-offsets.get(e.down)!,counts.get(e.up.join('|'))!.length===1 ? 6 : 1])
  }
  const gaps: [number,number,number][] = []
  for (const row of rows) for (let j=1;j<row.length;j++) {
    const i=index.get(row[j].slots[0])!
    gaps.push([i-1,i,(blocks[i-1].width+blocks[i].width)/2+gap])
  }
  const source=n, sink=n+1, size=n+2, eps=1e-5
  const cap = Array.from({length:size},()=>new Int32Array(size))
  for (let round=0;round<2*n;round++) {
    for (const row of cap) row.fill(0)
    for (const [a,b,d] of gaps) if (blocks[b].x-blocks[a].x-d<eps) cap[a][b]=1e7
    for (const [a,b,d,w] of costs) {
      const diff=blocks[a].x-blocks[b].x+d
      if (Math.abs(diff)<eps) { cap[a][b]+=w; cap[b][a]+=w }
      else { cap[source][diff<0?a:b]+=w; cap[diff<0?b:a][sink]+=w }
    }
    const prev=new Int32Array(size)
    for (;;) {
      prev.fill(-1); prev[source]=source
      const q=[source]
      for (const u of q) {
        if (prev[sink]>=0) break
        for (let v=0;v<size;v++) if (cap[u][v] && prev[v]<0) { prev[v]=u; q.push(v) }
      }
      if (prev[sink]<0) break
      let f=Infinity
      for (let v=sink;v!==source;v=prev[v]) f=Math.min(f,cap[prev[v]][v])
      for (let v=sink;v!==source;v=prev[v]) { cap[prev[v]][v]-=f; cap[v][prev[v]]+=f }
    }
    let step=Infinity
    for (const [a,b,d] of gaps) if (prev[a]>=0 && prev[b]<0) step=Math.min(step,blocks[b].x-blocks[a].x-d)
    for (const [a,b,d] of costs) {
      const dx=blocks[b].x-blocks[a].x-d
      if ((prev[a]>=0 && prev[b]<0 && dx>eps) || (prev[b]>=0 && prev[a]<0 && dx< -eps)) step=Math.min(step,Math.abs(dx))
    }
    if (!Number.isFinite(step) || step<eps) break
    blocks.forEach((b,i)=>{ if (prev[i]>=0) b.x+=step })
  }
}
