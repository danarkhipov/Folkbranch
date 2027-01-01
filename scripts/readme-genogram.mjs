// The README pictures show the genogram: on top of the demo family's own markers, a few more on the people the chart shows,
// and relationship lines of several kinds between them. Everyone is invented. Used by scripts/readme-shots.mjs and readme-demo.mjs.
const MARKERS = [
  ['Stephen', ['kinkeeper', 'entrepreneur', 'longevity']],
  ['Lucy', ['early-death']],
  ['Alex', ['emigrant']],
  ['Kate', ['peacemaker']],
  ['Max', ['first-higher-education']],
  ['Anne', ['caregiver']],
  ['John', ['breadwinner']],
]
// [a, b, kind, direction]: closeness, conflict, care (runs one way), a cut-off.
const TIES = [
  ['Stephen', 'John', 'close-conflict'],
  ['Anne', 'Stephen', 'care', 'forward'],
  ['Stephen', 'Lucy', 'close'],
  ['Stephen', 'Grace', 'conflict'],
  ['Lucy', 'Dana', 'care', 'forward'],
  ['Stephen', 'Max', 'cut-off'],
  ['Anne', 'John', 'close'],
  ['Kate', 'Alex', 'emotional-support', 'forward'],
]
const RU = { Stephen: 'Сергей', Lucy: 'Людмила', Alex: 'Алексей', Kate: 'Екатерина', Max: 'Максим', Anne: 'Анна', John: 'Иван', Dana: 'Дарья', Grace: 'Галина' }

export async function addGenogramToShots(B, cookie) {
  const call = async (p, json, method) => {
    const x = await fetch(`${B}/api/v1/${p}`, { method: method ?? (json ? 'POST' : 'GET'), headers: { cookie, origin: B, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
    if (!x.ok) throw new Error(`${p} ${x.status} ${await x.text()}`)
    return x.json()
  }
  const { persons } = await call('graph')
  // Surnames: Stephen, Lucy, Alex, Kate, Max, Grace, Anne and John are Whitlocks (Sokolovs in Russian); Dana too.
  const find = (en) => persons.find((p) => p.givenName === en || p.givenName === RU[en])
  for (const [name, kinds] of MARKERS) {
    const p = find(name)
    if (!p) continue
    const have = (p.markers ?? []).map((m) => m.kind)
    await call(`persons/${p.id}`, { markers: [...(p.markers ?? []), ...kinds.filter((k) => !have.includes(k)).map((kind, i) => ({ id: `shot-${name}-${i}`, kind }))] }, 'PATCH')
  }
  for (const [a, b, kind, direction] of TIES) {
    const pa = find(a), pb = find(b)
    if (pa && pb) await call('ties', { aId: pa.id, bId: pb.id, kind, ...(direction ? { direction } : {}) })
  }
}

// In 1.12 the global .portrait rule overrides TieRow's size-8 and fills a 44×52 button.
// Restore the intended 32px square in the capture browser only.
export async function prepareTiePortraits(page) {
  await page.addStyleTag({ content: '.tie-list .tie-face .portrait { width: 32px; height: 32px }' })
  const faces = await page.locator('.tie-list .tie-face .portrait').evaluateAll(nodes =>
    nodes.map(node => node.getBoundingClientRect().toJSON()))
  if (faces.length !== 5 || faces.some((r, i) => r.width !== 32 || r.height !== 32 || (i && r.top <= faces[i - 1].bottom))) {
    throw new Error('Expected five separate round portraits in Relationships')
  }
}
