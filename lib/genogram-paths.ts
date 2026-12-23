// A marker's icon as plain SVG path data in a 24-unit box, for the picture and the PDF, which draw paths rather than
// React components. Read from the icon's own drawing, so print and screen never differ.
import type { LucideIcon } from 'lucide-react'
import type { TablerIcon } from '@tabler/icons-react'

type Node = [string, Record<string, string | number>][]

const n = (v: unknown) => Number(v ?? 0)
const circle = (cx: number, cy: number, rx: number, ry = rx) => `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0`
const points = (p: unknown) => String(p ?? '').trim().split(/[\s,]+/).map(Number)

/**
 * Path data with every number written out apart. SVG lets an arc's two flags run into the next number ("a2 2 0 0022 17":
 * flags 0 and 0, then 22): browsers read that, the PDF writer does not.
 */
export function plainPath(d: string): string {
  const out: string[] = []
  const re = /([MmLlHhVvCcSsQqTtAaZz])|([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)|[\s,]+/g
  let cmd = '', i = 0
  const s = d.trim()
  while (i < s.length) {
    const c = s[i]
    if (/[MmLlHhVvCcSsQqTtAaZz]/.test(c)) { cmd = c; out.push(c); i++; continue }
    if (/[\s,]/.test(c)) { i++; continue }
    if (cmd === 'A' || cmd === 'a') {
      // Seven numbers: rx ry rotation, then two one-digit flags, then x y.
      const nums: string[] = []
      while (nums.length < 7 && i < s.length) {
        while (i < s.length && /[\s,]/.test(s[i])) i++
        if (nums.length === 3 || nums.length === 4) { nums.push(s[i]); i++; continue }
        re.lastIndex = i
        const m = re.exec(s)
        if (!m || m.index !== i || !m[2]) break
        nums.push(m[2]); i = re.lastIndex
      }
      out.push(nums.join(' '))
      continue
    }
    re.lastIndex = i
    const m = re.exec(s)
    if (!m || m.index !== i || !m[2]) { i++; continue }
    out.push(m[2]); i = re.lastIndex
  }
  return out.join(' ')
}

/** One element of an icon as path data; one the icon set does not use is left out. */
function toPath(tag: string, a: Record<string, string | number>): string {
  if (tag === 'path') return plainPath(String(a.d ?? ''))
  if (tag === 'circle') return circle(n(a.cx), n(a.cy), n(a.r))
  if (tag === 'ellipse') return circle(n(a.cx), n(a.cy), n(a.rx), n(a.ry))
  if (tag === 'line') return `M${n(a.x1)} ${n(a.y1)}L${n(a.x2)} ${n(a.y2)}`
  if (tag === 'rect') {
    const x = n(a.x), y = n(a.y), w = n(a.width), h = n(a.height), r = Math.min(n(a.rx ?? a.ry), w / 2, h / 2)
    return r ? `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z` : `M${x} ${y}h${w}v${h}h${-w}Z`
  }
  if (tag === 'polyline' || tag === 'polygon') {
    const p = points(a.points)
    const d = p.reduce((s, v, i) => (i % 2 ? `${s} ${v}` : `${s}${i ? 'L' : 'M'}${v}`), '')
    return tag === 'polygon' ? `${d}Z` : d
  }
  return ''
}

type PrintableIcon = LucideIcon | TablerIcon
const cache = new Map<PrintableIcon, string[]>()
/** What stands in for an icon that cannot be read: a plain ring. */
export const FALLBACK_PATHS = [circle(12, 12, 6)]

/** The icon's outline as path data, in its 24 × 24 box. A plain ring when the icon cannot be read. */
export function iconPaths(Icon: PrintableIcon): string[] {
  const known = cache.get(Icon)
  if (known) return known
  let node: Node | undefined
  try {
    // Lucide exposes icon nodes as props; Tabler returns SVG children directly.
    const el = (Icon as unknown as { render: (props: object, ref: null) => { props?: { icon?: { node?: Node }; iconNode?: Node; children?: unknown } } }).render({}, null)
    node = el?.props?.icon?.node ?? el?.props?.iconNode
    if (!node && Array.isArray(el?.props?.children)) {
      node = el.props.children.flat(Infinity).flatMap((child: unknown) => {
        if (!child || typeof child !== 'object') return []
        const element = child as { type?: unknown; props?: unknown }
        return typeof element.type === 'string' && element.props && typeof element.props === 'object'
          ? [[element.type, element.props as Record<string, string | number>] as [string, Record<string, string | number>]] : []
      })
    }
  } catch { /* drawn as a ring below */ }
  const out = nodePaths(node ?? [])
  cache.set(Icon, out)
  return out
}

/** An icon's outline from its drawing as Lucide describes it (lib/lucide-load.ts). A plain ring when it has none. */
export function nodePaths(node: readonly (readonly [string, object, ...unknown[]])[]): string[] {
  const paths = node.map(([tag, attrs]) => toPath(tag, attrs as Record<string, string | number>)).filter(Boolean)
  return paths.length ? paths : FALLBACK_PATHS
}
