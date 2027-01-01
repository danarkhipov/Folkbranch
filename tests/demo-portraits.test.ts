import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import sharp from 'sharp'
import { expect, it } from 'vitest'
import { DEMO_FAMILY } from '../lib/demo-data/demo-family'
import { PORTRAIT_YEARS } from '../lib/demo-data/demo-portraits'

const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')

it('keeps one distinct, dated square portrait for each member of the extended family', async () => {
  const seen = new Set<string>()
  for (const p of DEMO_FAMILY.people) {
    const bytes = readFileSync(`scripts/demo-portraits/${p.key}.webp`)
    const { data, info } = await sharp(bytes).removeAlpha().raw().toBuffer({ resolveWithObject: true })
    expect(info.width, p.key).toBe(info.height)
    expect(info.width, p.key).toBeGreaterThanOrEqual(64)
    expect(seen.has(digest(data)), p.key).toBe(false)
    seen.add(digest(data))
    const year = PORTRAIT_YEARS[p.key]
    expect(year, p.key).toBeGreaterThanOrEqual(Number(p.birth.match(/\d{4}/)?.[0]))
    expect(year, p.key).toBeLessThanOrEqual(Number(p.death.slice(0, 4) || 2024))
    let chroma = 0
    for (let i = 0; i < data.length; i += 3) {
      chroma += Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2])
    }
    const meanChroma = chroma / (info.width * info.height)
    if (year >= 2000) expect(meanChroma, p.key).toBeGreaterThan(8)
    if (year < 1960) expect(meanChroma, p.key).toBeLessThan(25)
  }
})

it('shares the landing portraits with the app', () => {
  const dir = 'landing/site/assets/family'
  const images = new Set(readdirSync(dir).filter(f => f.endsWith('.webp')).map(f => digest(readFileSync(`${dir}/${f}`))))
  for (const key of 'bas ana gav xen nik var fed olg gri mar iva ann tam pav ser lud vik ele ale dar kon iri'.split(' ')) {
    expect(images.has(digest(readFileSync(`scripts/demo-portraits/${key}.webp`))), key).toBe(true)
  }
})
