import { describe, expect, it } from 'vitest'
import { IconJewishStar, IconOm } from '@tabler/icons-react'
import { PDFDocument, rgb } from 'pdf-lib'
import { FALLBACK_PATHS, iconPaths } from '../lib/genogram-paths'
import { SPECIAL_MARKER_ICONS } from '../components/genogram-special-icons'

describe('specialist icons in print', () => {
  it('draws Tabler outlines as paths rather than a fallback ring', async () => {
    const page = (await PDFDocument.create()).addPage([100, 100])
    for (const Icon of [IconJewishStar, IconOm]) {
      const paths = iconPaths(Icon)
      expect(paths).not.toBe(FALLBACK_PATHS)
      expect(paths.length).toBeGreaterThan(0)
      for (const d of paths) expect(() => page.drawSvgPath(d, { x:0, y:100, scale:1, borderColor:rgb(0, 0, 0), borderWidth:1 })).not.toThrow()
    }
  })
  it('draws the project-specific outlines in print', async () => {
    const page = (await PDFDocument.create()).addPage([100, 100])
    expect(Object.keys(SPECIAL_MARKER_ICONS)).toHaveLength(12)
    for (const Icon of Object.values(SPECIAL_MARKER_ICONS)) {
      const paths = iconPaths(Icon)
      expect(paths).not.toBe(FALLBACK_PATHS)
      for (const d of paths) expect(() => page.drawSvgPath(d, { x:0, y:100, scale:1, borderColor:rgb(0, 0, 0), borderWidth:1 })).not.toThrow()
    }
  })
})
