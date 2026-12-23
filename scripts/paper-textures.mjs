// Makes the papers the chart can lie on (public/textures/*.webp): `node scripts/paper-textures.mjs`. Each is one small tile
// that repeats without a seam, drawn by arithmetic, no photograph: a warm tone with a grain only a few levels deep, so
// names and lines read over it as over plain paper. The landing paper is the landing's own grain (landing/site/assets/family/
// grain-128) on the landing's own tone. The tones are lib/chart-look.ts PAPER_COLORS: a tile's mean colour is its tone.
import { mkdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const root = fileURLToPath(new URL('..', import.meta.url))
const out = path.join(root, 'public/textures')
/** Pixels a side; shown at half that size, so the grain is sharp on a dense screen. */
let N = 384

let seed = 1
const rand = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const field = (fn) => { const f = new Float32Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) f[y * N + x] = fn(x, y); return f }
/** Smooth noise of `cx` by `cy` cells a side, its edges meeting. */
function noise(cx, cy = cx) {
  const g = Array.from({ length: cx * cy }, () => rand() * 2 - 1), s = (t) => t * t * (3 - 2 * t)
  return field((x, y) => {
    const u = (x / N) * cx, v = (y / N) * cy, i = Math.floor(u), j = Math.floor(v), fu = s(u - i), fv = s(v - j)
    const at = (a, b) => g[(b % cy) * cx + (a % cx)]
    return (at(i, j) * (1 - fu) + at(i + 1, j) * fu) * (1 - fv) + (at(i, j + 1) * (1 - fu) + at(i + 1, j + 1) * fu) * fv
  })
}
const add = (...parts) => { const f = new Float32Array(N * N); for (const [p, k] of parts) for (let i = 0; i < f.length; i++) f[i] += p[i] * k; return f }
/** The relief of a height, lit from the upper left. */
const lit = (h, d = 1) => field((x, y) => h[((y + d) % N) * N + ((x + d) % N)] - h[y * N + x])
/** Short fibres lying every way: `n` strokes up to `long` px. */
function fibres(n, long, width = 1) {
  const f = new Float32Array(N * N)
  for (let k = 0; k < n; k++) {
    let x = rand() * N, y = rand() * N, a = rand() * Math.PI * 2
    const steps = long * (0.4 + rand() * 0.6), tone = rand() < 0.65 ? -1 : 0.8, bend = (rand() - 0.5) * 0.06
    for (let s = 0; s < steps; s++) {
      const fade = Math.sin((s / steps) * Math.PI) * tone
      for (let w = 0; w < width; w++) f[(((Math.floor(y + w) % N) + N) % N) * N + (((Math.floor(x) % N) + N) % N)] = fade
      x += Math.cos(a); y += Math.sin(a); a += bend
    }
  }
  return f
}
/** A plain weave: threads over and under, each a little uneven. */
function weave(period) {
  const warp = noise(N / period, 32), weft = noise(32, N / period), w = (2 * Math.PI) / period
  return field((x, y) => {
    const over = Math.sign(Math.sin((x * w) / 2) * Math.sin((y * w) / 2)) || 1
    return (over > 0 ? Math.cos(x * w) : Math.cos(y * w)) * -0.5 + over * 0.12 + warp[y * N + x] * 0.45 + weft[y * N + x] * 0.45
  })
}

const PAPERS = {
  white: ['#fcfaf5', () => add([noise(256), 1], [lit(noise(128)), 0.8]), 1],
  watercolor: ['#f7f2e8', () => { const h = add([noise(84), 1], [noise(168), 0.7], [noise(320), 0.3]); return add([lit(h, 3), 1], [noise(256), 0.15]) }, 1.5],
  linen: ['#efe8da', () => add([weave(8), 1], [noise(256), 0.35]), 3],
  kraft: ['#f1e6d1', () => add([fibres(1500, 46), 1.5], [noise(256), 0.5], [noise(48, 160), 0.35]), 2.8],
  parchment: ['#f2e8d0', () => add([noise(9), 0.12], [noise(21), 0.3], [noise(256), 0.75], [lit(noise(110), 2), 0.7]), 2],
  cardboard: ['#ede7db', () => add([noise(256), 0.7], [noise(128), 0.7], [fibres(700, 16, 2), 1.3]), 2.8],
}

/** Between two shades of a grain, in levels of 255. */
const STEP = 1.6
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
async function save(name, tone, f, depth) {
  let mean = 0, sd = 0
  for (const v of f) mean += v / f.length
  for (const v of f) sd += (v - mean) ** 2 / f.length
  sd = Math.sqrt(sd)
  const rgb = hex(tone), raw = Buffer.alloc(N * N * 3)
  // Few levels, kept exactly: packing with loss takes just this quiet grain for nothing and leaves a flat colour.
  for (let i = 0; i < f.length; i++) {
    const d = Math.round(Math.max(-2.4, Math.min(2.4, (f[i] - mean) / sd)) * depth / STEP) * STEP
    // A shade is warmer than the paper: less of it goes to the red.
    for (let c = 0; c < 3; c++) raw[i * 3 + c] = Math.max(0, Math.min(255, Math.round(rgb[c] + d * [0.92, 1, 1.12][c])))
  }
  const file = path.join(out, `${name}.webp`)
  await sharp(raw, { raw: { width: N, height: N, channels: 3 } }).webp({ lossless: true, effort: 6 }).toFile(file)
  console.log(`${name}: ${(statSync(file).size / 1024).toFixed(1)} KB`)
}

mkdirSync(out, { recursive: true })
for (const [name, [tone, make, depth]] of Object.entries(PAPERS)) { seed = [...name].reduce((h, c) => h * 31 + c.charCodeAt(0), 7); await save(name, tone, make(), depth) }
// The landing's grain, 128 px there: four by four of it here, as large on the screen as on the site.
const own = await sharp(path.join(root, 'scripts/paper/landing-grain.webp')).greyscale().raw().toBuffer({ resolveWithObject: true })
const M = own.info.width, ch = own.info.channels
N = 256
seed = 5
await save('landing', '#f3ebdd', field((x, y) => {
  // Between its pixels, going round its edges: twice as large without turning into squares.
  const u = x / 2, v = y / 2, i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j, at = (a, b) => own.data[((b % M) * M + (a % M)) * ch]
  return (at(i, j) * (1 - fu) + at(i + 1, j) * fu) * (1 - fv) + (at(i, j + 1) * (1 - fu) + at(i + 1, j + 1) * fu) * fv
}), 2.4)
