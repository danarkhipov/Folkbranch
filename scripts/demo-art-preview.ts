// Writes a contact sheet of 36 invented portraits and a group photo per scene kind and per decade (old and recent), as PNG and JPEG, to the directory given.
//   node --disable-warning=ExperimentalWarning --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --import ./scripts/ts-register.mjs scripts/demo-art-preview.ts <outDir>
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { groupJpeg, groupScene, portraitJpeg, portraitSvg, type Look, type SceneKind } from '../lib/demo-art'

const outDir = process.argv[2]
if (!outDir) {
  console.error('usage: demo-art-preview.ts <outDir>')
  process.exit(2)
}
mkdirSync(outDir, { recursive: true })

// 36 looks: both sexes, babies to 97, years 1862-2024: 24 adults, 6 children and teens, 4 very old, 2 more adults.
const SPREAD: [Look['sex'], number, number][] = [
  ['M', 0, 2019], ['F', 4, 1968], ['M', 11, 1934], ['F', 17, 1952], ['M', 25, 1862], ['F', 31, 1881],
  ['M', 38, 1907], ['F', 44, 1923], ['M', 52, 1948], ['F', 58, 1962], ['M', 63, 1975], ['F', 66, 1985],
  ['M', 71, 1994], ['F', 74, 2003], ['M', 80, 1911], ['F', 86, 1936], ['M', 90, 1870], ['F', 90, 2024],
  ['M', 47, 1999], ['F', 29, 2011], ['M', 19, 1972], ['F', 9, 1895], ['M', 34, 1958], ['F', 56, 1894],
  ['M', 6, 2011], ['F', 8, 1956], ['M', 13, 1931], ['F', 15, 1975], ['M', 16, 2008], ['F', 2, 2019],
  ['F', 84, 1941], ['M', 88, 1925], ['F', 93, 1899], ['M', 97, 1962],
  ['M', 44, 2016], ['F', 61, 1903],
]
const looks: Look[] = SPREAD.map(([sex, age, year], i) => ({ key: `preview-${i}`, sex, age, year }))

const CELL_W = 200
const CELL_H = 250
const COLS = 6
const rows = Math.ceil(looks.length / COLS)
const cells = await Promise.all(looks.map(async (look, i) => ({
  input: await sharp(Buffer.from(portraitSvg(look))).resize(CELL_W, CELL_H).png().toBuffer(),
  left: (i % COLS) * CELL_W,
  top: Math.floor(i / COLS) * CELL_H,
})))
await sharp({ create: { width: COLS * CELL_W, height: rows * CELL_H, channels: 3, background: '#ffffff' } })
  .composite(cells)
  .png()
  .toFile(path.join(outDir, 'contact-sheet.png'))

const portraitBytes = await Promise.all(looks.map((look) => portraitJpeg(look)))
console.log(`portrait JPEG bytes: min ${Math.min(...portraitBytes.map((b) => b.length))}, max ${Math.max(...portraitBytes.map((b) => b.length))}`)

// One group photo per kind and decade: an old one (1938, sepia) and a recent one (2005, colour), from the same mix of people.
const KINDS: SceneKind[] = ['house', 'wedding', 'studio', 'table', 'yard', 'harbor', 'school', 'station']
const DECADES = [1938, 2005]
for (const [i, kind] of KINDS.entries()) {
  for (const year of DECADES) {
    const members = looks.slice(i * 2, i * 2 + 2 + (i % 3) * 3 + 1).map((look) => ({ ...look, year }))
    const scene = groupScene(kind, year, members)
    const jpg = await groupJpeg(scene)
    const base = `scene-${kind}-${year}`
    await sharp(Buffer.from(scene.svg)).png().toFile(path.join(outDir, `${base}.png`))
    writeFileSync(path.join(outDir, `${base}.jpg`), jpg)
    console.log(`${base}: ${members.length} members, JPEG ${jpg.length} bytes`)
  }
}
// A wedding with its couple first (the bride, then the groom) and six guests of about their age.
const weddingPeople: Look[] = [
  { key: 'wedding-bride', sex: 'F', age: 27, year: 1961 }, { key: 'wedding-groom', sex: 'M', age: 29, year: 1961 },
  { key: 'wedding-guest-1', sex: 'M', age: 28, year: 1961 }, { key: 'wedding-guest-2', sex: 'F', age: 30, year: 1961 },
  { key: 'wedding-guest-3', sex: 'M', age: 27, year: 1961 }, { key: 'wedding-guest-4', sex: 'F', age: 29, year: 1961 },
]
const weddingScene = groupScene('wedding', 1961, weddingPeople)
await sharp(Buffer.from(weddingScene.svg)).png().toFile(path.join(outDir, 'scene-wedding-guests-1961.png'))
console.log(`scene-wedding-guests-1961: ${weddingPeople.length} members, bride is member 0, groom member 1`)
console.log(`written to ${outDir}`)
