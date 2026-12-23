// Every transient notice is drawn by the one Toast (components/ui/toast.tsx). A cheap source scan keeps hand-rolled
// toast markup from coming back: a role="status"/"alert" element that is fixed or floating to the window, or one that
// uses the toast classes, outside the kit fails here. Inline messages inside a panel (not fixed) are not toasts.
// A real exception goes in ALLOWED with its reason.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const root = path.resolve(__dirname, '..')
const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name)
  return e.isDirectory() ? files(p) : /\.tsx$/.test(e.name) ? [p] : []
})
const sources = ['components', 'app'].flatMap((d) => files(path.join(root, d))).map((p) => ({ file: path.relative(root, p), lines: fs.readFileSync(p, 'utf8').split('\n') }))

const ALLOWED: Array<[string, string]> = [['components/ui/toast.tsx', 'the shared component itself']]
const NOTICE = /role=(["'{])(status|alert)|className=["'{`][^"'`]*\btoast\b/
const FLOATING = /\b(fixed|absolute|float)\b/

export const stray = (file: string, lines: string[]) => lines.flatMap((l, i) => (!ALLOWED.some(([f]) => f === file) && NOTICE.test(l) && (FLOATING.test(l) || /\btoast\b/.test(l)) ? [`${file}:${i + 1}: ${l.trim().slice(0, 100)}`] : []))

describe('toasts', () => {
  it('the scan can tell a hand-rolled toast from an inline message', () => {
    expect(stray('components/x.tsx', ['<div role="alert" className="float fixed bottom-4 px-3">{text}</div>']).length).toBe(1)
    expect(stray('components/x.tsx', ['<div className="float toast">{text}</div>']).length).toBe(1)
    expect(stray('components/x.tsx', ['<p role="alert" className="text-destructive">{text}</p>']).length).toBe(0)
  })
  it('no notice is drawn outside the kit', () => {
    expect(sources.flatMap((s) => stray(s.file, s.lines))).toEqual([])
  })
})
