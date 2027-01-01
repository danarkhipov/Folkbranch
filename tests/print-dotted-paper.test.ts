// A large sheet of dotted paper has tens of thousands of dots: pdf-lib overflowed the stack on them as one path (lib/print-chart.ts).
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { PDFDocument } from 'pdf-lib'
import { chartToPdf } from '../lib/print-chart'
import { layoutFamily } from '../lib/graph/layout'
import { planOneSheet } from '../lib/graph/print-plan'
import type { Person } from '../lib/types'

beforeAll(() => {
  vi.stubGlobal('fetch', async (url: string) => {
    const bytes = await readFile(join(process.cwd(), 'public', url))
    return { ok: true, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) }
  })
})
afterAll(() => vi.unstubAllGlobals())

it('exports a large tree on one dotted A3 sheet', async () => {
  const persons = Array.from({ length: 84 }, (_, i) => ({ id: `p${i}`, sex: 'F', hidden: true }) as unknown as Person)
  const layout = layoutFamily({ persons: [], parentChild: [], unions: [] }, { print: true })
  layout.bounds = { x: 0, y: 0, w: 5400, h: 3200 }
  layout.cards = new Map(persons.map((p, i) => [p.id, { id: p.id, x: 60 + (i % 14) * 406, y: Math.floor(i / 14) * 588 }]))
  const bytes = await chartToPdf({ layout, persons, plan: planOneSheet(layout, 'A3'), title: 'Family', hiddenLabel: 'Hidden', sheetLabel: () => '', sheet: { pattern: 'dots', ink: '#cfc6b2', paper: '#faf6ee' } })
  expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1)
})
