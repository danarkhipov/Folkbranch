// The kit's card row (components/ui/card-row.tsx) is the one row of a list: the files that were moved onto it must not grow an
// ad-hoc row again, and a row whose text is fully shown carries no title (a tooltip that repeats what is read, over its neighbours).
import fs from 'node:fs'
import path from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { CardRow, CardRowMain, RowBadge } from '../components/ui/card-row'

const root = path.resolve(__dirname, '..')

/** Files whose rows are the kit's; the file → why a line that looks like an old row is still right. */
const MIGRATED = ['components/genogram.tsx', 'components/genogram-ties.tsx', 'components/settings/genogram.tsx', 'components/check-lists.tsx', 'components/map/map-gaps.tsx', 'components/assistant-panel.tsx']
const ALLOWED: Array<[string, string, string]> = [
  ['components/genogram.tsx', 'Did not find it?', 'a button that offers to make something, not a row of a list'],
  ['components/genogram.tsx', 'Manage markers', 'a text link in the footer'],
  ['components/genogram.tsx', 'geno-strip', 'the pill of badges under a card\'s name: one pill, not a row of a list'],
  ['components/genogram.tsx', 'Remove the marker', 'the text button at the foot of the marker\'s editor'],
  ['components/genogram-ties.tsx', 'Delete the relationship', 'the text button at the foot of the relationship editor'],
  ['components/genogram-ties.tsx', 'setChoosing(true)', 'the one field of the editor that opens the kind picker'],
]
/** The old row: a list item, or a block, that takes the hover fill itself. */
const OLD_ROW = /<(li|div|button)\b[^>]*(hover:bg-muted|geno-item)/

describe('card rows', () => {
  it('the scan can tell an old row from the kit\'s', () => {
    expect(OLD_ROW.test('<li className="geno-item flex items-center gap-0.5">')).toBe(true)
    expect(OLD_ROW.test('<div className="flex rounded-lg hover:bg-muted">')).toBe(true)
    expect(OLD_ROW.test('<CardRow data-tie={tie.id}>')).toBe(false)
  })

  it.each(MIGRATED)('%s has no row of its own', (file) => {
    const found = fs.readFileSync(path.join(root, file), 'utf8').split('\n').flatMap((line, i) =>
      OLD_ROW.test(line) && !ALLOWED.some(([f, needle]) => f === file && line.includes(needle)) ? [`${file}:${i + 1}: ${line.trim().slice(0, 120)}`] : [])
    expect(found, 'use <CardRow>/<CardRowMain> from components/ui/card-row.tsx').toEqual([])
  })

  it('a row with its text fully shown has no title, and its actions are inside the card', () => {
    const html = renderToStaticMarkup(createElement(CardRow, { actions: createElement('button', { 'aria-label': 'Remove' }) },
      createElement(CardRowMain, { lead: createElement(RowBadge, null), title: 'Emigration', meta: '1912–' })))
    expect(html).not.toMatch(/\btitle=/)
    expect(html.indexOf('crow-actions')).toBeGreaterThan(html.indexOf('crow-main'))
    expect(html.lastIndexOf('</li>')).toBeGreaterThan(html.indexOf('crow-actions'))
  })

  it('a badge with no colour falls back to the neutral tint, and one with a colour sets its own', () => {
    expect(renderToStaticMarkup(createElement(RowBadge, null))).not.toContain('--rb-bg')
    expect(renderToStaticMarkup(createElement(RowBadge, { color: { bg: '#111', fg: '#222', border: '#333' } }))).toContain('--rb-bg:#111')
  })
})
