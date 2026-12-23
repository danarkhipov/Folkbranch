// Compares the database of an old release with the same database after an update. Both are `dumpDb` results (lib.mjs).
// Returns { lost, changed, expected, added }:
//   lost      a table, a column or a row that was there and is not (or a row's primary key that disappeared)
//   changed   a value that differs and is NOT one of the changes the migrations are meant to make
//   expected  the intended changes, counted and explained (icons → Lucide names; former top-level pages inside the main page)
//   added     tables and columns the new version has and the old one had not (row counts)
// Anything not listed in EXPECTED below is a finding. This file is the one place that says what a migration may change.
import { keyOf } from './lib.mjs'

const RECORD = new Set(['__drizzle_migrations', 'data_migrations'])
/** Columns a schema migration renamed (the values are the same, under the new name): 0010 proposals. */
const RENAMED = { proposals: { token_id: 'author_id', token_name: 'author_name' } }
const isIconish = (k) => k === 'icon'

/** A JSON text whose only differences are the values of `icon` keys. */
function sameExceptIcons(a, b) {
  let x, y
  try { x = JSON.parse(a); y = JSON.parse(b) } catch { return a === b }
  const walk = (p, q) => {
    if (Array.isArray(p) && Array.isArray(q)) return p.length === q.length && p.every((v, i) => walk(v, q[i]))
    if (p && q && typeof p === 'object' && typeof q === 'object') {
      const ks = new Set([...Object.keys(p), ...Object.keys(q)])
      for (const k of ks) { if (isIconish(k) && typeof p[k] === 'string' && typeof q[k] === 'string') { if (!iconOk(p[k], q[k])) return false; continue } if (!walk(p[k], q[k])) return false }
      return true
    }
    return p === q
  }
  return walk(x, y)
}
/** An old icon is either kept (already a Lucide name, or empty) or becomes `lucide:<name>`. */
const iconOk = (before, after) => (before === after && (before === '' || /^lucide:/.test(before))) || (before !== '' && /^lucide:[a-z0-9-]+$/.test(after) && !/^lucide:/.test(before)) || (before === '' && after === '')

export function compareDumps(oldD, newD, opts = {}) {
  const out = { lost: [], changed: [], expected: {}, added: {} }
  const note = (k, n = 1) => { out.expected[k] = (out.expected[k] ?? 0) + n }
  const find = (t, r) => keyOf(t, r)
  // the old top-level pages and which of them became the root, to judge parent/position changes
  const oldPages = oldD.pages?.rows ?? []
  const pageById = new Map(oldPages.map((p) => [p.id, p]))
  const topLevel = (p) => !p.parent_page_id || !pageById.has(p.parent_page_id) || pageById.get(p.parent_page_id).person_id !== p.person_id
  const byPerson = Map.groupBy(oldPages, (p) => p.person_id)
  const rootOf = new Map()
  for (const [pid, list] of byPerson) {
    const tops = list.filter(topLevel).sort((a, b) => a.position - b.position || (a.id < b.id ? -1 : 1))
    if (tops.length) rootOf.set(pid, tops[0].id)
  }
  for (const [name, t] of Object.entries(oldD)) {
    const n = newD[name]
    if (!n) { out.lost.push(`table ${name} (${t.rows.length} rows) is gone`); continue }
    if (RECORD.has(name)) continue
    const ren = RENAMED[name] ?? {}
    const missingCols = t.columns.filter((c) => !n.columns.includes(c) && !(c in ren && n.columns.includes(ren[c])))
    if (missingCols.length) out.lost.push(`${name}: column(s) ${missingCols.join(', ')} are gone`)
    const idx = new Map(n.rows.map((r) => [find(n, r), r]))
    for (const r of t.rows) {
      const k = find(t, r)
      const m = idx.get(k)
      if (!m) { out.lost.push(`${name}: row ${t.pk.map((c) => r[c]).join('/') || '(no key)'} is gone`); continue }
      idx.delete(k)
      for (const c of t.columns) {
        if (missingCols.includes(c)) continue
        const a = r[c], b = m[n.columns.includes(c) ? c : (ren[c] ?? c)]
        if (a === b) { if (ren[c] && !n.columns.includes(c)) note(`${name}.${c} renamed to ${ren[c]} (same values)`); continue }
        if (name === 'pages' && c === 'icon') {
          if (iconOk(a, b)) { note('pages.icon: emoji or text → lucide:<name>'); continue }
        } else if (name === 'pages' && (c === 'parent_page_id' || c === 'position')) {
          // former top-level pages (not the root) go inside the root; nothing else may move
          const root = rootOf.get(r.person_id)
          if (topLevel(r) && root && r.id !== root && m.parent_page_id === root) { note(`pages.${c}: former top-level page now inside the main page`); continue }
        } else if ((name === 'history' && c === 'changes') || (name === 'proposals' && c === 'ops')) {
          if (typeof a === 'string' && typeof b === 'string' && sameExceptIcons(a, b)) { note(`${name}.${c}: only icon values (emoji → lucide)`); continue }
        }
        out.changed.push(`${name} ${t.pk.map((p) => r[p]).join('/')} .${c}: ${JSON.stringify(a)?.slice(0, 80)} → ${JSON.stringify(b)?.slice(0, 80)}`)
      }
    }
    // rows that did not exist before: a migration may not invent rows in old tables
    if (idx.size) out.added[`${name} (new rows)`] = idx.size
  }
  for (const [name, n] of Object.entries(newD)) {
    if (!oldD[name]) out.added[`table ${name}`] = n.rows.length
    else {
      const add = n.columns.filter((c) => !oldD[name].columns.includes(c))
      if (add.length) out.added[`${name} columns`] = add.join(', ')
    }
  }
  // one main page per person after the update
  const np = newD.pages?.rows ?? []
  const nById = new Map(np.map((p) => [p.id, p]))
  const tops = Map.groupBy(np.filter((p) => !p.parent_page_id || !nById.has(p.parent_page_id) || nById.get(p.parent_page_id).person_id !== p.person_id), (p) => p.person_id)
  for (const [pid, l] of tops) if (l.length > 1 && !opts.allowSeveralRoots) out.changed.push(`person ${pid} still has ${l.length} top-level pages`)
  return out
}
