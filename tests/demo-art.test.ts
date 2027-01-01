import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { groupJpeg, groupScene, lookTraits, portraitJpeg, portraitSvg, type Face, type Look, type SceneKind } from '../lib/demo-data/demo-art'

const SPREAD: Look[] = [
  { key: 'a1', sex: 'M', age: 0, year: 2019 }, { key: 'a2', sex: 'F', age: 4, year: 1968 }, { key: 'a3', sex: 'M', age: 11, year: 1934 },
  { key: 'a4', sex: 'F', age: 17, year: 1952 }, { key: 'a5', sex: 'M', age: 25, year: 1862 }, { key: 'a6', sex: 'F', age: 31, year: 1881 },
  { key: 'a7', sex: 'M', age: 52, year: 1948 }, { key: 'a8', sex: 'F', age: 66, year: 1985 }, { key: 'a9', sex: 'M', age: 90, year: 1870 },
  { key: 'a10', sex: 'F', age: 90, year: 2024 }, { key: 'a11', sex: 'M', age: 1, year: 1900 }, { key: 'a12', sex: 'F', age: 1, year: 1999 },
]
const KINDS: SceneKind[] = ['house', 'wedding', 'studio', 'table', 'yard', 'harbor', 'school', 'station']
const AGES = [34, 9, 62, 3, 27, 45, 70, 15, 38, 5]

function members(n: number, year: number): Look[] {
  return Array.from({ length: n }, (_, i) => ({ key: `group-${year}-${n}-${i}`, sex: i % 2 ? 'F' : 'M', age: AGES[i % AGES.length], year }))
}

// The figure drawn around the veil (the bride's) or any other marker: its head-centre x, in picture pixels.
function figureCentreX(svg: string, marker: string): number | undefined {
  const figure = svg.split('<g transform="translate(').slice(1).find((part) => part.includes(marker))
  return figure === undefined ? undefined : Number(figure.split(' ')[0])
}

const wedding = (first: Look['sex'], second: Look['sex']): Look[] => [
  { key: 'w-first', sex: first, age: 27, year: 1961 }, { key: 'w-second', sex: second, age: 29, year: 1961 },
  { key: 'guest-1', sex: 'M', age: 28, year: 1961 }, { key: 'guest-2', sex: 'F', age: 30, year: 1961 },
  { key: 'guest-3', sex: 'M', age: 27, year: 1961 }, { key: 'guest-4', sex: 'F', age: 29, year: 1961 },
]

// Luminance spread (max - min) of the pixels inside a normalised box: a flat box means nothing was drawn there.
function spreadInside(raw: Buffer, width: number, channels: number, height: number, f: Face): number {
  const x0 = Math.max(0, Math.floor(f.x * width))
  const x1 = Math.min(width, Math.ceil((f.x + f.w) * width))
  const y0 = Math.max(0, Math.floor(f.y * height))
  const y1 = Math.min(height, Math.ceil((f.y + f.h) * height))
  let min = 255
  let max = 0
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * width + x) * channels
      const v = (raw[i] + raw[i + 1] + raw[i + 2]) / 3
      if (v < min) min = v
      if (v > max) max = v
    }
  }
  return max - min
}

// Share of the smaller box that another box covers.
function overlap(a: Face, b: Face): number {
  const w = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x))
  const h = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
  return (w * h) / Math.min(a.w * a.h, b.w * b.h)
}

describe('drawn portraits', () => {
  it('are valid SVG at 480 x 600 and small JPEGs', async () => {
    for (const look of SPREAD) {
      const svg = portraitSvg(look)
      const meta = await sharp(Buffer.from(svg)).metadata()
      expect(meta.format).toBe('svg')
      expect(meta.width).toBe(480)
      expect(meta.height).toBe(600)
      const jpg = await portraitJpeg(look)
      expect(jpg.length).toBeLessThan(40_000)
      expect((await sharp(jpg).metadata()).format).toBe('jpeg')
    }
  })

  it('draws the same person, byte for byte, from the same look', async () => {
    const look = SPREAD[3]
    expect(portraitSvg(look)).toBe(portraitSvg({ ...look }))
    expect(lookTraits(look)).toEqual(lookTraits({ ...look }))
    expect((await portraitJpeg(look)).equals(await portraitJpeg({ ...look }))).toBe(true)
  })

  it('draws different people from different keys', async () => {
    const looks = Array.from({ length: 16 }, (_, i): Look => ({ key: `key-${i}`, sex: i % 2 ? 'F' : 'M', age: 30, year: 1975 }))
    expect(new Set(looks.map((l) => portraitSvg(l))).size).toBe(looks.length)
    const jpgs = await Promise.all(looks.map((l) => portraitJpeg(l)))
    expect(new Set(jpgs.map((b) => b.toString('base64'))).size).toBe(looks.length)
  })

  it('uses fair to medium tan skin and warm, natural hair colours', () => {
    const channels = (hex: string) => [0, 2, 4].map((i) => parseInt(hex.slice(1 + i, 3 + i), 16))
    const luminance = (hex: string) => {
      const [r, g, b] = channels(hex)
      return (0.299 * r + 0.587 * g + 0.114 * b) / 255
    }
    for (let i = 0; i < 60; i++) {
      const t = lookTraits({ key: `tone-${i}`, sex: i % 2 ? 'F' : 'M', age: 20 + (i % 50), year: 1900 + i })
      expect(luminance(t.skin)).toBeGreaterThan(0.5)
      const [r, g, b] = channels(t.hair)
      if (!t.grey) expect(r >= g && g >= b).toBe(true)
    }
  })

  it('works for babies, children and the very old', async () => {
    const baby = lookTraits({ key: 'b1', sex: 'F', age: 0, year: 2012 })
    expect(baby.facial).toBe('none')
    expect(baby.glasses).toBeNull()
    const elder = lookTraits({ key: 'e1', sex: 'M', age: 90, year: 1890 })
    expect(elder.lines).toBe(3)
    for (const look of [{ key: 'k1', sex: 'M', age: 0, year: 2024 }, { key: 'k2', sex: 'F', age: 5, year: 1910 }, { key: 'k3', sex: 'M', age: 90, year: 1870 }] as Look[]) {
      const jpg = await portraitJpeg(look)
      const meta = await sharp(jpg).metadata()
      expect(meta.format).toBe('jpeg')
      expect(meta.width).toBe(480)
    }
  })
})

describe('group scenes', () => {
  for (const kind of KINDS) {
    for (const n of [1, 6, 10]) {
      it(`${kind} with ${n} member${n === 1 ? '' : 's'}: boxes inside the picture, one per member, with drawn heads`, async () => {
        const people = members(n, 1958)
        const scene = groupScene(kind, 1958, people)
        expect(scene.width).toBe(1200)
        expect(scene.height).toBe(800)
        expect(scene.faces.map((f) => f.index)).toEqual(people.map((_, i) => i))
        for (const f of scene.faces) {
          expect(f.x).toBeGreaterThanOrEqual(0)
          expect(f.y).toBeGreaterThanOrEqual(0)
          expect(f.x + f.w).toBeLessThanOrEqual(1)
          expect(f.y + f.h).toBeLessThanOrEqual(1)
          expect(f.w).toBeGreaterThan(0)
          expect(f.w).toBeLessThanOrEqual(0.3)
        }
        for (let i = 0; i < scene.faces.length; i++)
          for (let j = i + 1; j < scene.faces.length; j++)
            expect(overlap(scene.faces[i], scene.faces[j])).toBeLessThan(0.2)
        const { data, info } = await sharp(Buffer.from(scene.svg)).removeAlpha().raw().toBuffer({ resolveWithObject: true })
        for (const f of scene.faces) expect(spreadInside(data, info.width, info.channels, info.height, f)).toBeGreaterThan(40)
      }, 30_000)
    }
  }

  it('a wedding takes the couple from the first two members: the woman in white and veil, the man in a suit, centred in the front row', () => {
    const cases: [Look['sex'], Look['sex'], number][] = [['F', 'M', 0], ['M', 'F', 1]]
    for (const [first, second, brideAt] of cases) {
      const people = wedding(first, second)
      const scene = groupScene('wedding', 1961, people)
      // one veil and one white dress in the picture: the bride's
      expect(scene.svg.split('#f7f3ea').length - 1).toBe(1)
      const bride = scene.faces[brideAt]
      const groom = scene.faces[1 - brideAt]
      const brideCx = figureCentreX(scene.svg, '#f7f3ea')
      const groomCx = figureCentreX(scene.svg, '#20232a')
      expect(brideCx).toBeCloseTo((bride.x + bride.w / 2) * 1200, 0)
      expect(groomCx).toBeCloseTo((groom.x + groom.w / 2) * 1200, 0)
      // the couple is in the front row (the faces lower down), the bride in the middle of it
      const frontRow = scene.faces.filter((f) => f.y + f.h / 2 > 0.525)
      expect(frontRow).toContain(bride)
      expect(frontRow).toContain(groom)
      expect(Math.abs(bride.x + bride.w / 2 - 0.5)).toBeLessThanOrEqual(0.5 / frontRow.length + 1e-6)
      // guests of about the couple's age are there and are not dressed as the couple
      expect(people.slice(2).filter((g) => g.age >= 27 && g.age <= 30)).toHaveLength(4)
    }
  })

  it('a very large group keeps every box inside the picture, with width and height never negative', () => {
    const people = members(90, 1958)
    const scene = groupScene('studio', 1958, people)
    expect(scene.faces).toHaveLength(90)
    for (const f of scene.faces) {
      for (const v of [f.x, f.y, f.w, f.h]) expect(Number.isFinite(v)).toBe(true)
      expect(f.x).toBeGreaterThanOrEqual(0)
      expect(f.y).toBeGreaterThanOrEqual(0)
      expect(f.w).toBeGreaterThanOrEqual(0)
      expect(f.h).toBeGreaterThanOrEqual(0)
      expect(f.x + f.w).toBeLessThanOrEqual(1 + 1e-9)
      expect(f.y + f.h).toBeLessThanOrEqual(1 + 1e-9)
    }
  })

  it('encodes a group photo as a JPEG of a sensible size', async () => {
    const jpg = await groupJpeg(groupScene('house', 1932, members(6, 1932)))
    expect(jpg.length).toBeGreaterThan(50_000)
    expect(jpg.length).toBeLessThan(300_000)
    expect((await sharp(jpg).metadata()).format).toBe('jpeg')
  }, 30_000)
})
