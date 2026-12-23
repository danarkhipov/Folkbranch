// Every corner control of a dialog, sheet, popover, side panel or banner is the one shared control (components/ui/icon-button.tsx):
// CloseButton for close, DialogControl for expand, collapse, full screen and a neighbour action, so they all look and behave alike. A cheap source scan keeps an
// ad-hoc copy from coming back: an icon-only button that closes or expands something and does not use it fails here.
// Buttons that remove a row or a chip are not window controls and are left alone; a real exception goes in ALLOWED with its reason.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const root = path.resolve(__dirname, '..')
const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name)
  return e.isDirectory() ? files(p) : /\.tsx$/.test(e.name) ? [p] : []
})
const sources = ['components', 'app'].flatMap((d) => files(path.join(root, d))).map((p) => ({ file: path.relative(root, p), lines: fs.readFileSync(p, 'utf8').split('\n') }))

/** A window control by what it says (aria-label or title) or by its icon, on a native button or a Radix Close. */
const CONTROL = /(aria-label|title)=\{t\((['"])(Close|Collapse|Expand|Full screen)\2\)\}|<(X|XIcon|Maximize2|Minimize2|Expand)\b/
const OPENER = /<(button|PopoverPrimitive\.Close|DialogPrimitive\.Close|SheetClose)\b/

/** file → what the line holds → why it stays as it is. */
const ALLOWED: Array<[string, string, string]> = [
  ['components/ui/icon-button.tsx', '', 'the shared component itself'],
  ['components/ui/chip.tsx', 'removeLabel', 'the X that takes a tag off a chip; not a window control'],
  ['components/chart-view-menu.tsx', 'Show the whole family', 'clears a filter in the view menu; not a window control'],
  ['components/map-follow-chip.tsx', 'Stop following', 'ends a mode on a chip; not a window control'],
]
/** Dialogs that hide the kit's corner button, and what they show instead (a DialogControl or a Cancel button). */
const NO_CLOSE: Array<[string, string]> = [
  ['components/look-window.tsx', 'draws its own CloseButton in a header that stays in sight while the choices scroll'],
  ['components/person-pages.tsx', 'the list of pages on a phone draws its own CloseButton in the row of its heading'],
  ['components/photo-dialog.tsx', 'draws its own DialogControl close beside full screen and delete'],
  ['components/print-classic.tsx', 'keeps its CloseButton beside the title above the scrolling print controls'],
  ['components/print-dialog.tsx', 'draws its own CloseButton in a header that stays in sight while the options scroll'],
  ['components/settings/settings-dialog.tsx', 'draws its own DialogControl close inside its header'],
]
const allowed = (file: string, line: string) => ALLOWED.some(([f, needle]) => f === file && line.includes(needle))
/** A button that removes a row, a tag or a chip says what it removes and is not a window control. */
const REMOVER = /(aria-label|title)=\{[^}]*t\((['"])(Remove|Delete|Remove participant|Remove the marks|Remove the recording|Remove this edit|Remove relation)\2\)/
/** A button with a text label next to its icon ("Cancel", "Revoke") is a labelled action, not a corner control. */
const LABELLED = /<(X|XIcon|Maximize2|Minimize2|Expand)\b[^>]*\/>\s*(\{|[A-Za-z])/

// On a phone 100vh is the window with the browser's bars folded away, taller than what is on the screen (393 px against 283
// on a sideways iPhone), so a window sized by it loses its bottom. Emulated engines have no such bars: only the source can tell.
const TALL_VH: Array<[string, string]> = [
  ['components/text-dialog.tsx', 'its height is also capped by the dialog\'s own max-h in dvh'],
]
describe('window heights', () => {
  it('are measured against the part of the screen that is seen (dvh)', () => {
    const found = sources.filter(({ file, lines }) => !TALL_VH.some(([f]) => f === file) && lines.some((l) => l.includes('100vh'))).map((s) => s.file)
    expect(found, 'use 100dvh').toEqual([])
  })
})

describe('window controls', () => {
  it('the scan can tell a corner control from an ad-hoc one', () => {
    expect(OPENER.test(`<button className="bar-btn" aria-label={t('Close')} onClick={onClose}><X size={15} /></button>`)).toBe(true)
    expect(CONTROL.test(`<button className="bar-btn" aria-label={t('Close')} onClick={onClose}><X size={15} /></button>`)).toBe(true)
    expect(CONTROL.test(`<DialogControl label={t('Close')} onClick={onClose} />`)).toBe(false)
    expect(OPENER.test(`<DialogControl label={t('Close')} onClick={onClose} />`)).toBe(false)
  })

  it('every close, expand, collapse and full-screen control is a DialogControl', () => {
    const found: string[] = []
    for (const { file, lines } of sources) {
      lines.forEach((line, i) => {
        if (!OPENER.test(line) || !CONTROL.test(line)) return
        if (allowed(file, line) || REMOVER.test(line) || LABELLED.test(line)) return
        found.push(`${file}:${i + 1}: ${line.trim().slice(0, 140)}`)
      })
    }
    expect(found, 'use <CloseButton> or <DialogControl> from components/ui/icon-button.tsx').toEqual([])
  })

  it('a close button spread over several lines is caught too', () => {
    const bad: string[] = []
    for (const { file, lines } of sources) {
      const text = lines.join('\n')
      for (const m of text.matchAll(/<(button|PopoverPrimitive\.Close|DialogPrimitive\.Close|SheetClose)\b(?:=>|[^>])*?>[\s\S]{0,240}?<\/\1>/g)) {
        const chunk = m[0]
        if (!/\n/.test(chunk) || !CONTROL.test(chunk) || !/<(X|XIcon)\b/.test(chunk)) continue
        const first = chunk.split('\n')[0]
        if (allowed(file, chunk) || REMOVER.test(chunk) || LABELLED.test(chunk)) continue
        bad.push(`${file}: ${first.trim().slice(0, 100)}`)
      }
    }
    expect(bad, 'use <DialogControl>').toEqual([])
  })

  it('a dialog without its own close button says why', () => {
    const bad: string[] = []
    for (const { file, lines } of sources) {
      lines.forEach((line, i) => {
        if (!/showCloseButton=\{false\}/.test(line)) return
        if (!NO_CLOSE.some(([f]) => f === file)) bad.push(`${file}:${i + 1}`)
      })
    }
    expect(bad, 'add the file to NO_CLOSE with the reason, or drop showCloseButton={false}').toEqual([])
    for (const [f, reason] of NO_CLOSE) {
      expect(reason.length, f).toBeGreaterThan(10)
      const src = fs.readFileSync(path.join(root, f), 'utf8')
      expect(src, `${f} must still show a way out`).toMatch(/<(DialogControl|CloseButton)\b|\{t\('Cancel'\)\}|<ConfirmDialog\b/)
    }
  })

  it('a Radix Close that wraps nothing of its own is given the shared control', () => {
    const bad: string[] = []
    for (const { file, lines } of sources) {
      lines.forEach((line, i) => { if (/<(PopoverPrimitive|DialogPrimitive)\.Close\b/.test(line) && !/asChild/.test(line)) bad.push(`${file}:${i + 1}`) })
    }
    expect(bad).toEqual([])
  })

  it('every dialog the kit builds gets its close button from CloseButton', () => {
    const dialog = fs.readFileSync(path.join(root, 'components/ui/dialog.tsx'), 'utf8')
    expect(dialog).toMatch(/<CloseButton\b/)
    expect(dialog).not.toMatch(/XIcon/)
  })
})
