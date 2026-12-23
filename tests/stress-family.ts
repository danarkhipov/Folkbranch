import type { Graph, Person, Union, ParentLink } from '../lib/types'

export function stressFamily(seed: number): Graph {
  let state = seed * 7919
  const rand = (n: number) => Math.floor(((state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 2 ** 32) * n)
  const size = [30, 52, 78, 102, 135, 175, 230, 310, 475, 1000][(seed - 1) % 10] + (seed % 10 ? Math.floor(seed / 10) * 3 : 0)
  const persons: Person[] = [], unions: Union[] = [], parentChild: ParentLink[] = []
  const depth = 8 + seed % 3
  const levels: string[][] = Array.from({ length: depth }, () => [])
  function person(r: number, sex: Person['sex'], y = 1740 + 29 * r + rand(9)) {
    const id = 'p' + persons.length
    persons.push({ id, givenName: id, surname: '', sex, birthYear: y, birthDate: String(y), deathDate: '', markers: [] } as unknown as Person)
    levels[r].push(id)
    return id
  }
  function wed(aId: string, bId: string, divorced = false) {
    unions.push({ id: 'u' + unions.length, aId, bId, kind: 'marriage', endKind: divorced ? 'divorced' : '' } as Union)
  }
  function child(r: number, parents: string[], adopted = false, sex: Person['sex'] = rand(2) ? 'F' : 'M', year?: number) {
    const childId = person(r, sex, year)
    for (const parentId of parents) parentChild.push({ id: 'l' + parentChild.length, childId, parentId, kind: adopted ? 'adopted' : 'birth', certainty: 'family' } as ParentLink)
    return childId
  }
  const a = person(0,'M'), b = person(0,'F'), c = person(0,'M'), d = person(0,'F')
  wed(a,b); wed(c,d)
  const x = child(1,[a,b],false,'M',1773), y = child(1,[a,b],false,'M',1773)
  for (const p of persons.slice(-2)) Object.assign(p, { markers: [{ kind: 'twin', id: 'm'+p.id }] })
  const u = child(1,[c,d],false,'F'), v = child(1,[c,d],false,'F')
  wed(x,u,true); wed(y,v)
  const second = person(1,'F')
  wed(x,second)
  const m = child(2,[x,u],false,'M'), f = child(2,[y,v],false,'F')
  child(2,[x,second],true)
  wed(m,f)
  let root = child(3,[m,f])
  for (let r = 4; r < depth; r++) {
    const spouse = person(r-1, persons[+root.slice(1)].sex==='M'?'F':'M')
    wed(root,spouse)
    root = child(r,[root,spouse])
  }
  child(2,[y]); person(0,'U')
  for (let i=0; i<Math.min(4+rand(10),size- persons.length); i++) child(2,[x,second],false,'F',1810+i)
  const used = new Set(unions.flatMap(t => [t.aId,t.bId]))
  while (persons.length < size) {
    const r = 1 + rand(depth-2)
    const row = levels[r], pick = row.filter(id => !used.has(id))
    const p = pick[rand(pick.length)] ?? row[rand(row.length)]
    if (size-persons.length<3 || used.has(p) || rand(9)===0) {
      child(r+1,[p],false,undefined,1740+29*r+20+rand(49))
      continue
    }
    const sex = persons[+p.slice(1)].sex==='M'?'F':'M'
    const candidates = pick.filter(id => id!==p && persons[+id.slice(1)].sex===sex && !parentChild.some(l => l.childId===id && parentChild.some(k=>k.childId===p && k.parentId===l.parentId)))
    const partner = candidates.length && rand(3) ? candidates[rand(candidates.length)] : person(r,sex)
    const again = rand(5)===0 && size-persons.length>=5
    wed(p,partner,again); used.add(p); used.add(partner)
    if (again) {
      const next = person(r,sex)
      used.add(next); wed(p,next); child(r+1,[p,next])
    }
    const count = Math.min(1+rand(6),size-persons.length)
    for(let i=0;i<count;i++) child(r+1,[p,partner],rand(10)===0)
  }
  return { persons, unions, parentChild } as Graph
}
