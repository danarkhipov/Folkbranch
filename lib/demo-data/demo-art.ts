// Invented people and their photos, drawn by code in a flat, vintage-tinted style.
// Nothing here is a real face or a real photo: every picture is SVG built from numbers derived from its look's key.
import sharp from 'sharp'

export type Look = { key: string; sex: 'M' | 'F'; age: number; year: number }
export type SceneKind = 'house' | 'wedding' | 'studio' | 'table' | 'yard' | 'harbor' | 'school' | 'station'
export type Face = { index: number; x: number; y: number; w: number; h: number }
export type Scene = { svg: string; width: number; height: number; faces: Face[] }

type Collar = 'shirt' | 'v' | 'high' | 'peter' | 'round' | 'sailor' | 'hood'
type Outfit = { fill: string; collar: Collar; tie: 'tie' | 'bow' | 'none'; pattern: 'none' | 'stripe' | 'dots' | 'check'; jacket: boolean; shawl: boolean; accent: string }
type Role = 'bride' | 'groom' | null
export type Traits = {
  skin: string; hair: string; grey: boolean; style: string; facial: string; glasses: string | null; eye: string
  fw: number; fh: number; mouth: 'smile' | 'neutral' | 'serious' | 'open'; brow: 'arch' | 'flat' | 'thick'; tilt: number; lines: number
  outfit: Outfit; bonnet: boolean; backdrop: string; scarf: string
}

const GW = 1200
const GH = 800
const INK = '#2b1e16'
const FACE = 'M-84,-12 C-84,-78 -48,-112 0,-112 C48,-112 84,-78 84,-12 C84,46 58,96 0,108 C-58,96 -84,46 -84,-12Z'
const VIG = '<radialGradient id="vig" cx=".5" cy=".45" r=".75"><stop offset=".55" stop-color="#2a1d10" stop-opacity="0"/><stop offset="1" stop-color="#2a1d10" stop-opacity=".5"/></radialGradient>'

// Palettes. Eras by year: before 1900, 1900-29, 1930-59, 1960-79, 1980-2009, 2010 on.
const ERA_END = [1900, 1930, 1960, 1980, 2010]
// Fair, light, warm-light, olive-light and medium tan: the first two are "fair", which allows blond and red hair.
const SKIN = ['#f6dcc4', '#f0cca8', '#e4b088', '#d2a57c', '#b8835a']
const HAIR_FAIR = ['#2a1d14', '#3d2817', '#5b3a22', '#8a5a33', '#c8a25f', '#9b3d22', '#1f1a17', '#e0c17a']
const HAIR_DARK = ['#2a1d14', '#3d2817', '#1f1a17', '#4a2e1c', '#5b3a22']
const CHILD_FAIR = ['#c9a66b', '#e0c17a', '#b56b3a', '#8a5a33', '#d9b98a']
const CHILD_DARK = ['#4e3322', '#3d2817', '#2a1d14', '#5b3a22']
const GREYS = ['#b5b3ad', '#9c9a95', '#cfcdc7', '#ecebe6']
const IRIS = ['#4a3020', '#6b4a2b', '#3e6b7a', '#5a7a5a', '#6d7f8c', '#2f2a26']
const SCARVES = ['#8a3b33', '#4c6b7a', '#c9a66b', '#a65f4c', '#5e4b7d', '#7a3b52']
const ACCENTS = ['#7d2e2e', '#2c3e5c', '#5c4a2c', '#3f5f4a', '#6b3a5a']
const PASTEL = ['#e9c7c1', '#c9dcea', '#f1e3b0', '#d7e8cc', '#f0d6e8']
const DARK = ['#2b2a2e', '#343a46', '#3d2f2b', '#1f2229']
const BLOUSE = ['#e8dfcf', '#d9cbb3', '#f0ebe0', '#c7b7a0']
const CLOTH: string[][] = [
  ['#5b4a3a', '#3f4a4f', '#7b3f36', '#2f3a2c', '#6f5a46', '#4a3b33'],
  ['#4a4b5c', '#56414f', '#3c5a52', '#6b5a3c', '#7a2f2a', '#2d2d38'],
  ['#4c4f58', '#6e6248', '#55605a', '#8a8270', '#3a4358', '#7d5b4a'],
  ['#c96a2e', '#d8a33a', '#7d8c3c', '#9c4a3d', '#b5482f', '#5e7aa0', '#4f6b52'],
  ['#2e5e8e', '#8b2d3a', '#2b2f3a', '#5d8a77', '#c7a35d', '#7a5c8f', '#3e7d86'],
  ['#2f3e56', '#3a3a3a', '#8fb3c9', '#d9d4c4', '#5a6b4c', '#e0b9a4', '#2b2b2b', '#c3553c'],
]
const BACKDROP_MID = ['#7fa3a0', '#c8a766', '#a46f6c', '#8f9bb3', '#b7c29a', '#d9b38c']
const BACKDROP_NEW = ['#c9d3dc', '#e8e2d6', '#9fb0bd', '#dfe7e0', '#34414f']
const GLASSES = ['wire', 'round', 'round', 'square', 'rimless', 'square']
// Eight or more hair styles per sex and era: shape, then part (c, l, r). See hairParts().
const HAIR_STYLES: Record<'M' | 'F', string[][]> = {
  M: [
    ['cap-c', 'cap-l', 'cap-r', 'capv-c', 'comb-l', 'bald', 'curl', 'slick-l'],
    ['slick-l', 'slick-c', 'cap-l', 'capv-c', 'comb-r', 'crop', 'curl', 'bald'],
    ['crop', 'buzz', 'pomp', 'wave-l', 'wave-r', 'slick-c', 'comb-l', 'bald'],
    ['shag-c', 'shag-l', 'shag-r', 'pomp', 'crop', 'wave-r', 'comb-l', 'buzz'],
    ['crop', 'buzz', 'tousle', 'curl', 'slick-r', 'long-c', 'comb-l', 'bald'],
    ['buzz', 'crop', 'tousle', 'curl', 'slick-r', 'bun-c', 'bald', 'comb-l'],
  ],
  F: [
    ['bun-c', 'bun-l', 'capv-c', 'kerch', 'long-c', 'long-l', 'cap-c', 'bun-r'],
    ['bun-c', 'chignon', 'bob-c', 'bob-l', 'cap-c', 'kerch', 'long-c', 'wave-c'],
    ['wave-c', 'wave-l', 'bob-c', 'kerch', 'curl', 'pomp', 'bun-c', 'wave-r'],
    ['bouff', 'long-c', 'long-l', 'bob-c', 'curl', 'bun-c', 'kerch', 'wave-c'],
    ['bob-c', 'long-c', 'wave-c', 'pixie', 'pony', 'bob-l', 'bun-c', 'curl'],
    ['pixie', 'bob-c', 'long-c', 'pony', 'wave-c', 'bun-c', 'curl', 'long-l'],
  ],
}
const FACIAL: string[][] = [
  ['full', 'handlebar', 'full', 'handlebar', 'none', 'goatee'],
  ['handlebar', 'full', 'stache', 'none', 'short', 'none'],
  ['thin', 'none', 'none', 'thin', 'none', 'stache'],
  ['stache', 'sideburns', 'none', 'stache', 'none', 'short'],
  ['stubble', 'goatee', 'stache', 'none', 'stubble', 'sideburns'],
  ['stubble', 'short', 'goatee', 'none', 'stubble', 'none'],
]

// Deterministic draws: FNV-1a of the key seeds a small PRNG, so the same key always gives the same picture.
type Draw = { unit: () => number; pick: <T>(xs: readonly T[]) => T; chance: (p: number) => boolean }
function hash(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193)
  return h >>> 0
}
function draws(key: string): Draw {
  let a = hash(key)
  const unit = () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return { unit, pick: <T>(xs: readonly T[]) => xs[Math.floor(unit() * xs.length)], chance: (p: number) => unit() < p }
}
const eraOf = (year: number) => {
  let e = 0
  while (e < ERA_END.length && year >= ERA_END[e]) e++
  return e
}
const headScale = (age: number) => (age < 2 ? 1.22 : age < 6 ? 1.12 : age < 12 ? 1.06 : 1)

function outfitFor(look: Look, era: number, d: Draw): Outfit {
  const base: Outfit = { fill: d.pick(CLOTH[era]), collar: 'shirt', tie: 'none', pattern: 'none', jacket: false, shawl: false, accent: d.pick(ACCENTS) }
  const { sex, age } = look
  if (age < 2) return { ...base, fill: d.pick(PASTEL), collar: 'round', pattern: 'dots' }
  if (age < 12) return { ...base, collar: d.pick<Collar>(['sailor', 'peter', 'round']), tie: sex === 'M' ? 'bow' : d.pick(['bow', 'none'] as const), pattern: d.chance(0.3) ? 'dots' : 'none' }
  if (sex === 'M') {
    if (era <= 1) return { ...base, fill: d.pick(DARK), jacket: true, tie: d.pick(['tie', 'bow'] as const) }
    if (era === 2) return d.chance(0.55) ? { ...base, fill: d.pick(DARK), jacket: true, tie: 'tie' } : { ...base, pattern: 'check' }
    if (era === 3) return { ...base, pattern: d.pick(['stripe', 'none'] as const), tie: d.pick(['tie', 'none'] as const) }
    if (era === 4) return { ...base, collar: d.pick<Collar>(['v', 'shirt']) }
    return { ...base, collar: d.pick<Collar>(['hood', 'v', 'shirt']) }
  }
  if (era === 0) return { ...base, fill: d.pick(BLOUSE), collar: 'high', shawl: age > 40 && d.chance(0.5) }
  if (era === 1) return { ...base, fill: d.pick(BLOUSE), collar: d.pick<Collar>(['high', 'peter']), shawl: d.chance(0.4) }
  if (era === 2) return { ...base, collar: 'round', pattern: d.chance(0.3) ? 'dots' : 'none' }
  if (era === 3) return { ...base, collar: 'peter', pattern: d.pick(['dots', 'stripe', 'none'] as const) }
  if (era === 4) return { ...base, collar: d.pick<Collar>(['round', 'v']) }
  return { ...base, collar: d.pick<Collar>(['hood', 'round', 'v']) }
}

// Everything that makes one invented person different from another, derived from look.key.
export function lookTraits(look: Look): Traits {
  const d = draws(look.key)
  const { sex, age, year } = look
  const era = eraOf(year)
  const child = age < 12
  const skin = d.pick(SKIN)
  const fair = SKIN.indexOf(skin) <= 1
  const grey = age >= 50 && d.chance(Math.min(0.92, (age - 48) / 34))
  const colour = child ? d.pick(fair ? CHILD_FAIR : CHILD_DARK) : d.pick(fair ? HAIR_FAIR : HAIR_DARK)
  const hair = grey ? d.pick(GREYS) : colour
  const bald = sex === 'M' && age >= 45 && d.chance((age - 40) / 90)
  const styled = d.pick(HAIR_STYLES[sex][era])
  const style = age < 2 ? 'wisp' : bald ? d.pick(['bald', 'comb-l', 'comb-r']) : styled
  const facial = sex === 'M' && age >= 16 ? d.pick(FACIAL[era]) : 'none'
  const specs = d.chance(0.08 + Math.max(0, age - 35) / 120)
  return {
    skin, hair, grey, style, facial,
    glasses: specs && year >= 1890 && age >= 6 ? GLASSES[era] : null,
    eye: d.pick(IRIS),
    fw: 0.9 + d.unit() * 0.16,
    fh: 0.94 + d.unit() * 0.12,
    mouth: child ? d.pick(['open', 'smile'] as const) : d.pick(['smile', 'neutral', 'serious'] as const),
    brow: d.pick(['arch', 'flat', 'thick'] as const),
    tilt: (d.unit() - 0.5) * 6,
    lines: age >= 50 ? Math.min(3, 1 + Math.floor((age - 50) / 15)) : 0,
    outfit: outfitFor(look, era, d),
    bonnet: age < 2 && d.chance(0.6),
    backdrop: era >= 4 ? d.pick(BACKDROP_NEW) : d.pick(BACKDROP_MID),
    scarf: d.pick(SCARVES),
  }
}

// ---- drawing: every figure is drawn around its head centre at (0,0), in its own units ----

// The body runs down past the bottom of every picture, so nobody ends in mid-air: it is cut by the frame or hidden by someone in front.
const torso = (half: number, top: number) =>
  `M${-half},900 L${-half},${top + 70} C${-half},${top + 24} ${-half * 0.7},${top + 4} ${-half * 0.42},${top} L${half * 0.42},${top} C${half * 0.7},${top + 4} ${half},${top + 24} ${half},${top + 70} L${half},900Z`

function patternDef(kind: Outfit['pattern'], id: string): string {
  if (kind === 'dots') return `<pattern id="${id}" width="12" height="12" patternUnits="userSpaceOnUse"><circle cx="6" cy="6" r="2.4" fill="#fff" opacity=".3"/></pattern>`
  if (kind === 'stripe') return `<pattern id="${id}" width="14" height="14" patternUnits="userSpaceOnUse"><rect width="6" height="14" fill="#fff" opacity=".18"/></pattern>`
  if (kind === 'check') return `<pattern id="${id}" width="24" height="24" patternUnits="userSpaceOnUse"><rect width="12" height="24" fill="#000" opacity=".14"/><rect width="24" height="12" fill="#000" opacity=".14"/></pattern>`
  return ''
}

function collarSvg(c: Collar, skin: string): string {
  switch (c) {
    case 'shirt': return `<path d="M-36,138 L0,204 L36,138Z" fill="#f1ede4"/><path d="M-18,140 L0,172 L18,140Z" fill="${skin}"/>`
    case 'v': return `<path d="M-30,140 L0,186 L30,140Z" fill="${skin}"/>`
    case 'high': return '<path d="M-38,134 Q0,122 38,134 L40,162 Q0,172 -40,162Z" fill="#efe8da"/><path d="M-36,150 Q0,160 36,150" fill="none" stroke="#b9ab92" stroke-width="1.6" stroke-dasharray="2 3"/>'
    case 'peter': return '<path d="M-64,156 Q-22,128 0,146 Q22,128 64,156 Q46,214 0,210 Q-46,214 -64,156Z" fill="#f2ede2"/>'
    case 'round': return '<path d="M-36,140 Q0,180 36,140" fill="none" stroke="rgba(0,0,0,.25)" stroke-width="9"/>'
    case 'sailor': return `<path d="M-46,140 L0,182 L46,140 L92,176 L112,262 L-112,262 L-92,176Z" fill="#f4f1ea" stroke="#23324f" stroke-width="4"/><path d="M-30,140 L0,182 L30,140Z" fill="${skin}"/>`
    case 'hood': return `<path d="M-30,140 L0,186 L30,140Z" fill="${skin}"/><path d="M-10,166 L-12,206 M10,166 L12,206" stroke="#e9e4d8" stroke-width="2.2"/>`
  }
}

function neckwear(o: Outfit): string {
  if (o.tie === 'tie') return `<path d="M-7,164 L7,164 L13,240 L0,262 L-13,240Z" fill="${o.accent}"/><path d="M-9,158 L9,158 L8,172 L-8,172Z" fill="${o.accent}"/>`
  if (o.tie === 'bow') return `<path d="M0,172 L-28,158 L-28,186Z M0,172 L28,158 L28,186Z" fill="${o.accent}"/><circle cy="172" r="5" fill="${o.accent}"/>`
  return ''
}

// Hair is a back layer (behind the face, may fall over the shoulders) and a front layer (the cap over the forehead).
function hairParts(style: string, col: string): { back: string; front: string } {
  const [shape, part = 'c'] = style.split('-')
  const s = part === 'l' ? -1 : part === 'r' ? 1 : 0
  const cap = (top: number, line: number, drop = 8) =>
    `<path d="M-88,${drop} C-96,${top + 12} -60,${top} 0,${top} C60,${top} 96,${top + 12} 88,${drop} C84,${line - 8} 64,${line} 46,${line} Q0,${line + 12} -46,${line} C-64,${line} -84,${line - 8} -88,${drop}Z" fill="${col}"/>`
  const capP = (top: number, line: number, drop?: number) =>
    cap(top, line, drop) + `<path d="M${30 * s},${top + 8} L${26 * s},${line + 2}" stroke="#000" stroke-opacity=".22" stroke-width="1.6" fill="none"/>`
  const solid = (d: string) => `<path d="${d}" fill="${col}"/>`
  const stroke = (d: string, w: number) => `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round"/>`
  const dots = (pts: number[][]) => pts.map(([x, y, r]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="${col}"/>`).join('')
  const ring = Array.from({ length: 9 }, (_, i) => {
    const a = Math.PI * (1 + i / 8)
    return [98 * Math.cos(a), -18 + 112 * Math.sin(a), 17]
  })
  const BOB = 'M-94,-30 C-104,30 -100,70 -84,84 L84,84 C100,70 104,30 94,-30 C88,-100 40,-128 0,-128 C-40,-128 -88,-100 -94,-30Z'
  const LONG = 'M-96,-40 C-112,40 -110,120 -98,170 L98,170 C110,120 112,40 96,-40 C90,-100 40,-130 0,-130 C-40,-130 -90,-100 -96,-40Z'
  const SHAG = 'M-98,-40 C-108,20 -104,80 -92,112 L-70,96 L-60,120 L-40,100 L0,118 L40,100 L60,120 L70,96 L92,112 C104,80 108,20 98,-40 C92,-110 40,-130 0,-130 C-40,-130 -92,-110 -98,-40Z'
  const wrap = (back: string, front: string) => ({ back, front })
  switch (shape) {
    case 'capv': return wrap('', capP(-146, -80))
    case 'slick': return wrap('', capP(-120, -86) + '<path d="M-56,-104 Q-8,-122 44,-112" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="3" stroke-linecap="round"/>')
    case 'comb': return wrap('', cap(-118, -96) + stroke('M-84,-44 C-72,-108 -20,-118 40,-106 C60,-100 72,-96 84,-94', 9))
    case 'crop': return wrap('', cap(-118, -92, 4))
    case 'buzz': return wrap('', cap(-116, -104, 2))
    case 'pomp': return wrap('', capP(-150, -84) + solid('M-36,-120 C-10,-170 40,-164 52,-124Z'))
    case 'curl': return wrap(dots(ring), cap(-124, -80, 6))
    case 'wave': return wrap(dots([[-92, -54, 18], [92, -54, 18], [-96, -16, 18], [96, -16, 18], [-90, 22, 18], [90, 22, 18]]), capP(-124, -76))
    case 'shag': return wrap(solid(SHAG), cap(-124, -62))
    case 'tousle': return wrap('', cap(-126, -80) + dots([[-34, -126, 14], [8, -134, 16], [44, -122, 13]]))
    case 'long': return wrap(solid(LONG), capP(-124, -72))
    case 'bob': return wrap(solid(BOB), capP(-124, -70))
    case 'bun': return wrap(dots([[38 * s, s ? -126 : -146, 30]]), capP(-120, -78))
    case 'chignon': return wrap(dots([[0, -146, 44]]), cap(-126, -80))
    case 'bouff': return wrap(`<ellipse cx="0" cy="-100" rx="124" ry="108" fill="${col}"/>`, cap(-132, -80))
    case 'pony': return wrap(solid('M64,-108 C112,-84 120,-6 98,52 C92,66 86,72 80,78 C78,40 74,-20 58,-92Z'), capP(-124, -86))
    case 'pixie': return wrap('', capP(-122, -70, 20))
    case 'kerch': return wrap('', `${solid('M-96,-14 C-100,-124 -50,-138 0,-138 C50,-138 100,-124 96,-14 C90,-40 60,-70 30,-80 Q0,-72 -30,-80 C-60,-70 -90,-40 -96,-14Z')}<circle cx="78" cy="-16" r="14" fill="${col}"/>${stroke('M84,-4 Q100,28 92,56 M76,-2 Q82,30 70,52', 12)}`)
    case 'bald': return wrap('', stroke('M-86,-20 C-92,-66 -74,-96 -44,-108 M86,-20 C92,-66 74,-96 44,-108', 8))
    case 'wisp': return wrap('', stroke('M-30,-112 Q-22,-126 -12,-116 M-4,-118 Q2,-132 10,-120 M14,-112 Q24,-124 32,-112', 3))
    default: return wrap('', capP(-124, -74))
  }
}

function facialHair(kind: string, col: string): string {
  const beard = (bottom: number) => `M-86,-6 C-90,${bottom - 56} -62,${bottom} 0,${bottom} C62,${bottom} 90,${bottom - 56} 86,-6 C78,30 60,46 36,50 Q0,56 -36,50 C-60,46 -78,30 -86,-6Z`
  const thin = 'M-15,40 Q0,35 15,40 Q8,46 0,44 Q-8,46 -15,40Z'
  const thick = 'M-21,41 Q0,30 21,41 Q11,50 0,47 Q-11,50 -21,41Z'
  const curl = 'M-21,41 C-36,40 -42,28 -38,20 C-36,28 -30,34 -21,38Z'
  const bar = (d: string) => `<path d="${d}" fill="${col}"/>`
  const pair = (d: string) => bar(d) + `<g transform="scale(-1 1)">${bar(d)}</g>`
  switch (kind) {
    case 'full': return bar(beard(116)) + bar(thick)
    case 'short': return bar(beard(94)) + bar(thin)
    case 'handlebar': return bar(thick) + pair(curl)
    case 'stache': return bar(thick)
    case 'thin': return bar(thin)
    case 'goatee': return bar(thin) + bar('M-15,78 Q0,116 15,78 Q0,88 -15,78Z')
    case 'sideburns': return pair('M-86,-34 L-79,30 L-68,26 L-74,-34Z')
    case 'stubble': return `<path d="M-84,-4 C-84,46 -58,96 0,108 C58,96 84,46 84,-4 C70,20 50,38 0,40 C-50,38 -70,20 -84,-4Z" fill="${col}" opacity=".28"/>`
    default: return ''
  }
}

function glassesSvg(style: string): string {
  const col = style === 'wire' ? '#a8905a' : style === 'rimless' ? '#8d949b' : '#262220'
  const w = style === 'square' ? 4.2 : style === 'rimless' ? 1.6 : style === 'wire' ? 1.8 : 3
  const lens = (x: number) => (style === 'square' ? `<rect x="${x - 21}" y="-22" width="42" height="30" rx="6"/>` : `<circle cx="${x}" cy="-7" r="20"/>`)
  return `<g fill="rgba(200,224,232,.16)" stroke="${col}" stroke-width="${w}">${lens(-33)}${lens(33)}<path d="M-13,-10 Q0,-17 13,-10M-54,-12 L-84,-6M54,-12 L84,-6" fill="none"/></g>`
}

function eyeSvg(x: number, rx: number, ry: number, iris: string, tilt: number): string {
  return `<g transform="translate(${x} -6) rotate(${tilt.toFixed(2)})"><ellipse rx="${rx}" ry="${ry}" fill="#f6f1e8"/><circle r="${(ry * 0.78).toFixed(2)}" fill="${iris}"/><circle r="${(ry * 0.4).toFixed(2)}" fill="#1c1410"/><circle cx="${(ry * 0.3).toFixed(2)}" cy="${(-ry * 0.3).toFixed(2)}" r="${(ry * 0.18).toFixed(2)}" fill="#fff" opacity=".85"/><path d="M${-rx},${(-ry * 0.2).toFixed(2)} Q0,${(-ry * 2.1).toFixed(2)} ${rx},${(-ry * 0.2).toFixed(2)}" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/></g>`
}

function mouthSvg(kind: Traits['mouth']): string {
  if (kind === 'smile') return '<path d="M-20,56 Q0,72 20,56 Q0,62 -20,56Z" fill="#9b4f45"/>'
  if (kind === 'open') return '<path d="M-18,54 Q0,82 18,54 Q0,60 -18,54Z" fill="#6b2c28"/><path d="M-13,57 Q0,62 13,57 L11,62 Q0,66 -11,62Z" fill="#f7f2ea"/>'
  if (kind === 'serious') return '<path d="M-17,62 Q0,58 17,62" fill="none" stroke="#8c4b40" stroke-width="3" stroke-linecap="round"/>'
  return '<path d="M-16,60 Q0,66 16,60" fill="none" stroke="#8c4b40" stroke-width="3.2" stroke-linecap="round"/>'
}

function wrinkles(n: number): string {
  if (!n) return ''
  let s = ''
  for (let i = 0; i < n; i++) s += `<path d="M-40,${-72 - i * 10} Q0,${-80 - i * 10} 40,${-72 - i * 10}" fill="none" stroke="#6a3f2a" stroke-opacity=".3" stroke-width="1.6"/>`
  s += '<path d="M-54,-12 l-9,-3 M-54,-4 l-10,1 M-54,4 l-8,4 M54,-12 l9,-3 M54,-4 l10,1 M54,4 l8,4" stroke="#6a3f2a" stroke-opacity=".35" stroke-width="1.4"/>'
  if (n >= 2) s += '<path d="M-26,36 Q-36,52 -32,66 M26,36 Q36,52 32,66" fill="none" stroke="#6a3f2a" stroke-opacity=".3" stroke-width="2"/>'
  return s
}

// The head, in its own units (scaled by k): ears, face, hair, features, glasses, the cap of hair on top.
function head(look: Look, t: Traits, id: string, k: number): string {
  const { age } = look
  const baby = age < 2
  const child = age < 12
  const rx = baby ? 17 : child ? 15.5 : 14
  const ry = baby ? 12 : child ? 9.5 : 8
  const hairLayer = hairParts(t.style, t.style.startsWith('kerch') ? t.scarf : t.hair)
  const brow = (s: number) => `<path d="M${-48 * s},-28 Q${-33 * s},${t.brow === 'arch' ? -44 : -32} ${-18 * s},-28" fill="none" stroke="${baby ? '#d8c4a4' : t.hair}" stroke-width="${t.brow === 'thick' ? 5.5 : 3}" stroke-linecap="round"/>`
  const ears = `<ellipse cx="-84" cy="4" rx="15" ry="25" fill="${t.skin}"/><ellipse cx="84" cy="4" rx="15" ry="25" fill="${t.skin}"/><ellipse cx="-86" cy="6" rx="6" ry="12" fill="#3a2010" opacity=".16"/><ellipse cx="86" cy="6" rx="6" ry="12" fill="#3a2010" opacity=".16"/>`
  const blush = child ? '<circle cx="-46" cy="26" r="15" fill="#e0716a" opacity=".2"/><circle cx="46" cy="26" r="15" fill="#e0716a" opacity=".2"/>' : ''
  const nose = baby ? '' : '<path d="M0,-4 Q7,16 4,26 Q0,31 -6,28" fill="none" stroke="#7a4632" stroke-opacity=".55" stroke-width="2.6" stroke-linecap="round"/><path d="M-8,31 Q0,35 8,31" fill="none" stroke="#7a4632" stroke-opacity=".4" stroke-width="2"/>'
  return `<g transform="scale(${(k * t.fw).toFixed(3)} ${(k * t.fh).toFixed(3)})"><defs><radialGradient id="${id}sh" cx=".36" cy=".3" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".2"/><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#2a1608" stop-opacity=".22"/></radialGradient></defs>` +
    `${hairLayer.back}${ears}<path d="${FACE}" fill="${t.skin}"/><path d="${FACE}" fill="url(#${id}sh)"/>${blush}${wrinkles(t.lines)}${facialHair(t.facial, t.hair)}${nose}${mouthSvg(baby ? 'smile' : t.mouth)}` +
    `${eyeSvg(-33, rx, ry, t.eye, t.tilt)}${eyeSvg(33, rx, ry, t.eye, -t.tilt)}${brow(1)}${brow(-1)}${t.glasses ? glassesSvg(t.glasses) : ''}${hairLayer.front}` +
    `${t.bonnet ? '<path d="M-92,-4 C-100,-128 100,-128 92,-4 C70,-66 -70,-66 -92,-4Z" fill="#f7f2e8" stroke="#d9cfbd" stroke-width="2"/>' : ''}</g>`
}

// One person in local units: head centre at (0,0), body below. role dresses the bride and groom of a wedding.
function person(look: Look, t: Traits, id: string, role: Role): string {
  const { age } = look
  const half = age < 2 ? 96 : age < 12 ? 124 : 150
  const top = age < 2 ? 124 : age < 12 ? 140 : 146
  const o: Outfit = role === 'bride' ? { ...t.outfit, fill: '#f6f1e6', collar: 'v', tie: 'none', pattern: 'none', jacket: false, shawl: false }
    : role === 'groom' ? { ...t.outfit, fill: '#20232a', collar: 'shirt', tie: 'bow', pattern: 'none', jacket: true, shawl: false, accent: '#20232a' }
    : t.outfit
  const veil = role === 'bride' ? '<path d="M-124,-40 C-138,-196 138,-196 124,-40 C130,40 150,110 164,200 L-164,200 C-150,110 -130,40 -124,-40Z" fill="#f7f3ea" opacity=".9"/>' : ''
  const hood = o.collar === 'hood' ? `<path d="M-84,170 C-96,100 -60,56 0,56 C60,56 96,100 84,170Z" fill="${o.fill}" stroke="rgba(0,0,0,.2)" stroke-width="2"/>` : ''
  const lapels = o.jacket ? '<path d="M-38,140 L-74,240 L-26,250 L2,170Z M38,140 L74,240 L26,250 L-2,170Z" fill="rgba(0,0,0,.28)"/>' : ''
  // A shawl is a cape over the shoulders with a V of blouse showing at the front.
  const shawl = o.shawl ? '<path d="M-150,160 C-150,240 -150,300 -150,900 L150,900 L150,160 C120,150 80,146 30,150 L0,200 L-30,150 C-80,146 -120,150 -150,160Z" fill="#3b302b" opacity=".93"/>' : ''
  const pattern = o.pattern === 'none' ? '' : `<path d="${torso(half, top)}" fill="url(#${id}pat)"/>`
  return `<defs>${patternDef(o.pattern, `${id}pat`)}</defs>${veil}` +
    `<path d="M-30,84 L-32,172 L32,172 L30,84Z" fill="${t.skin}"/><path d="M-30,118 Q0,134 30,118 L32,150 Q0,162 -32,150Z" fill="#000" opacity=".12"/>` +
    `${hood}<path d="${torso(half, top)}" fill="${o.fill}"/>${pattern}${lapels}${collarSvg(o.collar, t.skin)}${neckwear(o)}${shawl}${head(look, t, id, headScale(age))}`
}

// ---- backgrounds, tone and scenes ----

function sepia(a: number): string {
  const s = [0.393, 0.769, 0.189, 0.349, 0.686, 0.168, 0.272, 0.534, 0.131]
  const id = [1, 0, 0, 0, 1, 0, 0, 0, 1]
  const m = s.map((v, i) => +(a * v + (1 - a) * id[i]).toFixed(3))
  return [m[0], m[1], m[2], 0, 0, m[3], m[4], m[5], 0, 0, m[6], m[7], m[8], 0, 0, 0, 0, 0, 1, 0].join(' ')
}

// Before 1960 the picture is sepia (stronger the older), 1960-79 faded, after that true colour.
function tone(year: number): { defs: string; attr: string } {
  const body = year < 1960 ? `<feColorMatrix type="matrix" values="${sepia(year < 1900 ? 0.95 : year < 1930 ? 0.85 : 0.7)}"/>` : year < 1980 ? '<feColorMatrix type="saturate" values=".7"/>' : ''
  return body ? { defs: `<filter id="tone" color-interpolation-filters="sRGB">${body}</filter>`, attr: ' filter="url(#tone)"' } : { defs: '', attr: '' }
}

const svgDoc = (w: number, h: number, defs: string, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>${defs}</defs>${body}</svg>`

function portraitBack(year: number, colour: string): { defs: string; svg: string } {
  if (year < 1960) return {
    defs: '<radialGradient id="bgo" cx=".5" cy=".4" r=".75"><stop offset="0" stop-color="#e9dcc0"/><stop offset="1" stop-color="#5b4832"/></radialGradient>',
    svg: '<rect width="480" height="600" fill="url(#bgo)"/><ellipse cx="240" cy="260" rx="190" ry="250" fill="#f7eedb" opacity=".25"/><rect width="480" height="600" fill="url(#vig)"/>',
  }
  if (year < 1980) return { defs: '', svg: `<rect width="480" height="600" fill="${colour}"/><rect width="480" height="600" fill="url(#vig)"/>` }
  return {
    defs: `<linearGradient id="bgn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${colour}"/><stop offset="1" stop-color="#f1ede6"/></linearGradient>`,
    svg: '<rect width="480" height="600" fill="url(#bgn)"/>',
  }
}

// A studio portrait, 480 x 600: old prints get a cream mat, later ones none.
export function portraitSvg(look: Look): string {
  const t = lookTraits(look)
  const f = tone(look.year)
  const back = portraitBack(look.year, t.backdrop)
  const mat = look.year < 1960 ? '<path d="M0,0H480V600H0Z M24,24V576H456V24Z" fill="#e9dfc7" fill-rule="evenodd"/><rect x="24" y="24" width="432" height="552" fill="none" stroke="#7d6a4e" stroke-width="1.5"/>' : ''
  return svgDoc(480, 600, `${f.defs}${back.defs}${VIG}`, `<g${f.attr}>${back.svg}<g transform="translate(240 268)">${person(look, t, 'p', null)}</g></g>${mat}`)
}

export async function portraitJpeg(look: Look): Promise<Buffer> {
  return sharp(Buffer.from(portraitSvg(look))).jpeg({ quality: 78, mozjpeg: true }).toBuffer()
}

type Placed = { index: number; cx: number; cy: number; s: number }
const centreOut = (xs: number[]) => xs.reduce<number[]>((out, x, i) => (i % 2 === 0 ? [...out, x] : [x, ...out]), [])
// Rows: back row = the older half of the adults (taller, behind); front row = everyone else.
// In a wedding the first two members are the couple, whatever their ages: the woman is the bride and the man the groom
// (two of the same sex: the first is the bride). They take the middle of the front row; every other member is a guest, dressed as usual.
function layout(kind: SceneKind, members: Look[]): { placed: Placed[]; roles: Role[] } {
  const byAgeDesc = (a: number, b: number) => members[b].age - members[a].age
  const all = members.map((_, i) => i)
  const adults = all.filter((i) => members[i].age >= 12).sort(byAgeDesc)
  const roles: Role[] = members.map(() => null)
  const pinned: number[] = []
  if (kind === 'wedding' && members.length === 1) {
    roles[0] = members[0].sex === 'F' ? 'bride' : 'groom'
    pinned.push(0)
  } else if (kind === 'wedding' && members.length >= 2) {
    const swapped = members[0].sex === 'M' && members[1].sex === 'F'
    const bride = swapped ? 1 : 0
    const groom = swapped ? 0 : 1
    roles[bride] = 'bride'
    roles[groom] = 'groom'
    pinned.push(bride, groom)
  }
  const pool = adults.filter((i) => !pinned.includes(i))
  const back = members.length > 3 ? pool.slice(0, Math.floor(pool.length / 2)) : []
  const front = [...pinned, ...all.filter((i) => !back.includes(i) && !pinned.includes(i)).sort(byAgeDesc)]
  const rows = back.length ? [back.sort(byAgeDesc), front] : [front]
  const two = rows.length === 2
  // The couple takes the two middle places of the front row, the bride in the very centre, the others fill outwards.
  const coupleOrder = (row: number[]) => {
    const m = row.length
    const slots = Array.from({ length: m }, (_, i) => i).sort((a, b) => Math.abs(a - (m - 1) / 2) - Math.abs(b - (m - 1) / 2) || a - b)
    const out: number[] = new Array(m)
    pinned.forEach((i, j) => { out[slots[j]] = i })
    row.filter((i) => !pinned.includes(i)).forEach((i, j) => { out[slots[pinned.length + j]] = i })
    return out
  }
  // Harbour and table scenes keep the people smaller, so the scenery shows between them.
  const squeeze = kind === 'harbor' || kind === 'table' ? 0.62 : 1
  const placed: Placed[] = []
  rows.forEach((row, r) => {
    const front = r === rows.length - 1
    const cols = kind === 'wedding' && front && pinned.length ? coupleOrder(row) : centreOut(row)
    const slot = GW / cols.length
    const cap = two ? (r === 0 ? 0.9 : 0.98) : 1.2
    const cy = two ? (r === 0 ? 292 : kind === 'table' ? 500 : kind === 'school' ? 520 : 548) : 430
    cols.forEach((index, j) => {
      const age = members[index].age
      const grow = age < 2 ? 0.55 : age < 6 ? 0.7 : age < 12 ? 0.82 : 1
      // Floored: with very many people in one row the figures get small, never negative.
      placed.push({ index, cx: slot * (j + 0.5), cy, s: Math.max(0.05, Math.min(cap, (slot / 2 - 14) / 150) * grow * squeeze) })
    })
  })
  return { placed, roles }
}

const sky = (top: string, bottom: string, h: number) =>
  `<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient><rect width="${GW}" height="${h}" fill="url(#sky)"/>`
const repeat = (n: number, f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i)).join('')

// Background (behind the people) and foreground (over them) for each kind of place.
function scenery(kind: SceneKind): [string, string] {
  switch (kind) {
    case 'house': return [
      sky('#b9d3e4', '#f1e6cf', 640) + '<rect y="110" width="1200" height="530" fill="#c9b596"/>' + repeat(21, (i) => `<rect y="${110 + i * 26}" width="1200" height="2" fill="#6d5a40" opacity=".16"/>`) +
        '<rect y="630" width="1200" height="170" fill="#7c8a58"/><rect x="460" y="630" width="280" height="22" fill="#b8ad99"/>' +
        '<path d="M430,190 L600,92 L770,190Z" fill="#6e4b3a"/><rect x="500" y="170" width="200" height="460" fill="#4e3224"/><rect x="520" y="190" width="160" height="440" fill="#6b4632"/>' +
        '<rect x="290" y="250" width="130" height="150" fill="#dfe8ea" stroke="#f4f0e6" stroke-width="8"/><rect x="780" y="250" width="130" height="150" fill="#dfe8ea" stroke="#f4f0e6" stroke-width="8"/>',
      '']
    case 'wedding': return [
      `<defs><radialGradient id="glow" cx=".5" cy=".3" r=".6"><stop offset="0" stop-color="#f7efd8"/><stop offset="1" stop-color="#f7efd8" stop-opacity="0"/></radialGradient></defs>` +
        `<rect width="${GW}" height="${GH}" fill="#cfc3ab"/><rect x="220" y="60" width="66" height="740" fill="#ebe2cf"/><rect x="914" y="60" width="66" height="740" fill="#ebe2cf"/>` +
        '<path d="M300,800 L300,330 C300,120 900,120 900,330 L900,800Z" fill="#3e3a44"/><path d="M300,800 L300,330 C300,120 900,120 900,330 L900,800Z" fill="url(#glow)"/>' +
        '<path d="M300,800 L300,330 C300,120 900,120 900,330 L900,800" fill="none" stroke="#e6dcc8" stroke-width="18"/><path d="M480,800 L720,800 L640,600 L560,600Z" fill="#8c3434"/>',
      '']
    case 'studio': return [
      `<defs><radialGradient id="spot" cx=".5" cy=".3" r=".6"><stop offset="0" stop-color="#fff4dc" stop-opacity=".4"/><stop offset="1" stop-color="#fff4dc" stop-opacity="0"/></radialGradient></defs>` +
        `<rect width="${GW}" height="${GH}" fill="#5b4a66"/>` + repeat(21, (i) => `<rect x="${i * 60}" width="30" height="${GH}" fill="#2a1f33" opacity=".16"/>`) +
        `<rect y="620" width="${GW}" height="180" fill="#6b5240"/><rect width="${GW}" height="${GH}" fill="url(#spot)"/>` +
        '<rect x="1040" y="430" width="100" height="200" fill="#d8cfbc"/><rect x="1020" y="418" width="140" height="18" fill="#efe8d8"/><rect x="60" y="470" width="90" height="150" fill="#d8cfbc"/>',
      '']
    case 'table': return [
      `<rect width="${GW}" height="${GH}" fill="#d9cba9"/><rect x="60" y="70" width="300" height="300" fill="#e9f0ee" stroke="#c8bda3" stroke-width="12"/>` +
        '<rect x="205" y="70" width="10" height="300" fill="#c8bda3"/><rect x="60" y="215" width="300" height="10" fill="#c8bda3"/>' +
        '<path d="M30,40 Q90,240 40,420 L0,420 Z" fill="#8e5c4f"/><rect x="860" y="110" width="220" height="170" fill="#a67f5c"/><rect x="880" y="130" width="180" height="130" fill="#7f9aa6"/>',
      `<rect y="676" width="${GW}" height="124" fill="#f1ece0"/><rect y="668" width="${GW}" height="12" fill="#e4dccb"/>` +
        [170, 400, 800, 1030].map((x) => `<ellipse cx="${x}" cy="690" rx="62" ry="13" fill="#ffffff" stroke="#c9bda6"/>`).join('') +
        '']
    case 'yard': return [
      sky('#9fc7e0', '#f2eee0', 520) + '<circle cx="150" cy="330" r="120" fill="#6f8d58"/><circle cx="330" cy="300" r="130" fill="#5f7f4e"/><circle cx="880" cy="300" r="140" fill="#5f7f4e"/><circle cx="1080" cy="340" r="110" fill="#6f8d58"/>' +
        `<rect y="500" width="${GW}" height="300" fill="#8ba663"/>` + repeat(34, (i) => `<rect x="${i * 36}" y="470" width="20" height="90" fill="#f1ecdd"/>`) +
        '<rect y="520" width="1200" height="12" fill="#e4dccb"/><rect y="548" width="1200" height="10" fill="#e4dccb"/>',
      '']
    case 'harbor': return [
      sky('#a9cfe6', '#f4ead6', 420) + `<rect y="380" width="${GW}" height="170" fill="#5d8ea5"/>` + repeat(8, (i) => `<rect x="${(i * 173) % 1200}" y="${400 + i * 18}" width="90" height="3" fill="#ffffff" opacity=".3"/>`) +
        '<path d="M760,420 L1040,420 L1000,468 L800,468Z" fill="#7a3d2e"/><rect x="760" y="432" width="280" height="6" fill="#f1ebdc"/><rect x="900" y="230" width="6" height="190" fill="#e8e0cc"/><path d="M906,240 L906,410 L1000,410Z" fill="#f6f1e2"/>' +
        `<rect y="520" width="${GW}" height="280" fill="#9b9284"/>` + repeat(3, (i) => `<rect x="${120 + i * 420}" y="500" width="20" height="24" fill="#41464b"/>`),
      '']
    case 'school': return [
      `<rect width="${GW}" height="${GH}" fill="#9b5a44"/>` + repeat(34, (i) => `<rect y="${i * 24 + 6}" width="${GW}" height="2" fill="#e0d2bc" opacity=".45"/>`) +
        '<rect y="90" width="1200" height="16" fill="#e6dccb"/>' + [80, 380, 720, 1020].map((x) => `<rect x="${x}" y="130" width="100" height="170" fill="#e9eef0" stroke="#f5f0e6" stroke-width="8"/>`).join('') +
        '<rect x="520" y="250" width="160" height="330" fill="#5a3d33"/>',
      '<rect x="150" y="640" width="900" height="40" fill="#c7c0b1"/><rect x="110" y="680" width="980" height="40" fill="#b5ae9f"/><rect x="70" y="720" width="1060" height="80" fill="#a39c8d"/>']
    case 'station': return [
      sky('#b6d0dc', '#efe6cf', 540) + '<path d="M0,460 Q200,360 420,430 T900,420 T1200,440 L1200,540 L0,540Z" fill="#8c9e7c"/>' +
        '<rect y="250" width="560" height="270" fill="#7a2f2a"/><rect y="236" width="560" height="18" fill="#3a3a3a"/><rect y="440" width="560" height="14" fill="#e0c98f"/>' +
        repeat(5, (i) => `<rect x="${40 + i * 104}" y="290" width="80" height="70" fill="#d7d0b8"/>`) +
        `<rect y="540" width="${GW}" height="260" fill="#aaa398"/><rect y="540" width="${GW}" height="10" fill="#d7b23c"/>` +
        '<rect x="1020" y="160" width="8" height="390" fill="#3d3d3d"/><circle cx="1024" cy="160" r="18" fill="#f6e7a7"/><rect x="640" y="140" width="160" height="44" fill="#2f4a3a"/>',
      '']
  }
}

// A group photo: the people in rows over a scene, 1200 x 800.
// faces are the head boxes, normalised to 0..1 (top-left origin), one per member, in the order of members.
// Boxes are kept inside the picture with width and height never negative, whatever the number of members.
// A 'wedding' takes its couple from the first two members (see layout): the bride is the woman, the groom the man.
export function groupScene(kind: SceneKind, year: number, members: Look[]): Scene {
  const unit = (v: number) => Math.min(1, Math.max(0, v))
  const boxIn = (x: number, y: number, w: number, h: number) => {
    const x0 = unit(x)
    const y0 = unit(y)
    return { x: x0, y: y0, w: Math.max(0, Math.min(w, 1 - x0)), h: Math.max(0, Math.min(h, 1 - y0)) }
  }
  const { placed, roles } = layout(kind, members)
  const traits = members.map((m) => lookTraits(m))
  const [back, front] = scenery(kind)
  const f = tone(year)
  const figures = placed.map((p) => `<g transform="translate(${p.cx.toFixed(1)} ${p.cy.toFixed(1)}) scale(${p.s.toFixed(3)})">${person(members[p.index], traits[p.index], `m${p.index}`, roles[p.index])}</g>`)
  // Paper grain over the whole photo, so the picture has the texture of a scanned print.
  const grain = `<rect width="${GW}" height="${GH}" filter="url(#grain)" opacity=".25"/>`
  const body = `<g${f.attr}>${back}${figures.join('')}${front}${year < 1960 ? `<rect width="${GW}" height="${GH}" fill="url(#vig)"/>` : ''}${grain}</g>`
  const frame = year < 1960 ? '<rect x="6" y="6" width="1188" height="788" fill="none" stroke="#efe5cc" stroke-width="12"/>' : ''
  const faces: Face[] = placed.map((p) => {
    const t = traits[p.index]
    const k = headScale(members[p.index].age) * p.s
    return { index: p.index, ...boxIn((p.cx - 84 * t.fw * k) / GW, (p.cy - 112 * t.fh * k) / GH, (168 * t.fw * k) / GW, (220 * t.fh * k) / GH) }
  }).sort((a, b) => a.index - b.index)
  const grainDef = '<filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="1.4" numOctaves="1" seed="4"/><feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  2 0 0 0 -1"/></filter>'
  return { svg: svgDoc(GW, GH, `${f.defs}${VIG}${grainDef}`, body + frame), width: GW, height: GH, faces }
}

export async function groupJpeg(scene: Scene): Promise<Buffer> {
  return sharp(Buffer.from(scene.svg)).jpeg({ quality: 80, mozjpeg: true }).toBuffer()
}
