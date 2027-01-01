import { useId } from 'react'
import type { MarkerKind } from '@/lib/genogram'
import { MARKER_ICONS } from '../genogram-icons'
import { Tag } from 'lucide-react'
import { COLORS } from '@/lib/chart-style'

export interface FanEntry {
  id?: string
  relation?: string
  name: string
  detail: string
  years: string
  place: string
  photo?: string
  badges?: MarkerKind[]
}

const branches = [
  ['#f3e2d4', '#a85e39'], ['#dce9e7', '#477d7b'],
  ['#e6ead9', '#74864e'], ['#efdee1', '#965c6c'],
]
const point = (r: number, deg: number) => {
  const angle = deg * Math.PI / 180
  return [r * Math.sin(angle), -r * Math.cos(angle)]
}
const sector = (r: number, R: number, a: number, b: number) =>
  `M${point(r, a)}L${point(R, a)}A${R} ${R} 0 0 1 ${point(R, b)}L${point(r, b)}A${r} ${r} 0 0 0 ${point(r, a)}Z`

const COMPACT_CORE = 72
// Compact rings get thinner as the depth grows, so 1..5 rings fill the frame without a big empty middle.
const COMPACT_STEP = [0, 260, 200, 160, 140, 130]
const COMPACT_SIZE = [16, 16, 15, 14, 13, 13]

// Keep the first three rings horizontal. Extra generations grow outwards instead of taking space from the names.
export function fanRadii(depth: number, compact = false) {
  if (compact) {
    const step = COMPACT_STEP[depth] ?? 130
    return Array.from({ length: depth + 1 }, (_, g) => (g ? COMPACT_CORE + g * step : COMPACT_CORE))
  }
  if (depth === 1) return [112, 408]
  return depth === 2 ? [112, 321, 549] : [106, 264, 434, 604, 784, 964].slice(0, depth + 1)
}

/** A long word always stays inside its sector. The full name remains available on focus and in the list. */
function fit(word: string, width: number, size: number) {
  const room = Math.floor(width / (size * 0.65))
  const chars = [...word]
  return chars.length <= room ? word : chars.slice(0, room - 1).join('') + '…'
}

function Caption({ entry, generation: g, wide, compact }: { entry: FanEntry; generation: number; wide: boolean; compact: boolean }) {
  const clip = useId()
  const size = compact ? COMPACT_SIZE[g] : !g || wide ? 19 : g >= 4 ? 15 : 17
  const width = compact ? (g ? 115 : 96) : !g ? 157 : g >= 4 ? 166 : wide ? 178 : g === 1 ? 138 : 146
  const radius = g >= 3 || !entry.photo ? 0 : !g ? 34 : wide ? 29 : 21
  const words = entry.name.split(/\s+/)
  const names = words.length < 2 ? [entry.name] : [words[0], words.slice(1).join(' ')]
  const extra = [entry.years, wide && g !== 0 && entry.place].filter(Boolean) as string[]
  const badges = entry.badges?.slice(0, 3) ?? []
  const rows = names.length + extra.length + (badges.length ? 1 : 0)
  const line = size * 1.25
  const top = -(rows * line + (radius ? 2 * radius + 10 : 0)) / 2
  const baseline = top + (radius ? 2 * radius + 10 : 0) + size
  return (
    <g className="fan-caption" textAnchor="middle" pointerEvents="none">
      {radius > 0 && <>
        <clipPath id={clip}><circle cy={top + radius} r={radius} /></clipPath>
        <circle cy={top + radius} r={radius + 2} fill="white" />
        <image href={entry.photo} clipPath={`url(#${clip})`} x={-radius} y={top} width={2 * radius} height={2 * radius} preserveAspectRatio="xMidYMid slice" />
      </>}
      {names.map((word, i) => <text key={i} y={baseline + i * line} fontSize={size} fontWeight={600} className="font-serif" fill={COLORS.ink}>{fit(word, width, size)}</text>)}
      {extra.map((word, i) => <text key={i} y={baseline + (names.length + i) * line - 2} fontSize={size - 2} fill={COLORS.soft}>{fit(word, width, size - 2)}</text>)}
      {badges.map((kind, i) => {
        const Icon = MARKER_ICONS[kind.icon] ?? Tag
        return <Icon key={kind.id} x={(i - badges.length / 2) * line} y={baseline + (rows - 1) * line - size} size={size} color={COLORS.accent} />
      })}
    </g>
  )
}

// Upright curved lines on the broad inner rings, radial labels on the narrow outer rings.
function ArcName({ entry, g, radius, span }: { entry: FanEntry; g: number; radius: number; span: number }) {
  const id = useId()
  const size = span >= 90 ? 19 : COMPACT_SIZE[g]
  const arc = Math.min(span - 5, 72)
  const room = Math.PI * arc / 180 * (radius - size)
  const words = entry.name.split(/\s+/)
  const lines = words.length > 1 && entry.name.length * size * 0.64 > room
    ? [words[0], words.slice(1).join(' ')] : [entry.name]
  return <g className="fan-caption" pointerEvents="none">
    {lines.map((word, i) => {
      const r = radius + (lines.length / 2 - i - 0.8) * size * 1.2
      return <g key={i}>
        <path id={id + i} d={`M${point(r, -arc / 2)}A${r} ${r} 0 0 1 ${point(r, arc / 2)}`} fill="none" />
        <text textAnchor="middle" fontSize={size} fontWeight={600} className="font-serif" fill={COLORS.ink}>
          <textPath href={'#' + id + i} startOffset="50%">{fit(word, room, size)}</textPath>
        </text>
      </g>
    })}
  </g>
}

// A single known parent can use the entire sector of their child in the names-only view.
// Keep the original slot indices for the number key, the branch colours and the phone list.
function compactAngles(levels: (FanEntry | null)[][]) {
  const angles = [[{ start: -90, span: 180 }]]
  for (let g = 1; g < levels.length; g++) {
    angles.push(levels[g].map((_, i) => {
      const parent = angles[g - 1][i >> 1]
      if (!levels[g][i ^ 1]) return parent
      const span = parent.span / 2
      return { start: parent.start + (i % 2) * span, span }
    }))
  }
  return angles
}

export function FanPicture({ levels, label, onOpen, compact = false }: {
  levels: (FanEntry | null)[][]; label: string; onOpen: (id: string) => void; compact?: boolean
}) {
  const radii = fanRadii(levels.length - 1, compact)
  const r = radii[radii.length - 1] + 12
  const angles = compact ? compactAngles(levels) : null
  const action = (entry: FanEntry) => {
    const id = entry.id
    if (!id) return {}
    return {
      role: 'button', tabIndex: 0, 'aria-label': entry.detail,
      className: 'fan-hit cursor-pointer',
      onClick: () => onOpen(id),
      onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(id) } },
    }
  }
  return (
    <svg viewBox={`${-r} ${-r} ${2 * r} ${1.27 * r}`} className={`block h-full w-full${compact ? ' fan-compact' : ''}`} role="group" aria-label={label}>
      {levels.map((level, g) => level.map((entry, i) => {
        if (compact && !entry) return null
        const span = angles?.[g][i].span ?? 208 / level.length
        const start = angles?.[g][i].start ?? -104 + i * span
        const mid = start + span / 2
        const outer = radii[g], inner = radii[g - 1] ?? 0
        const ring = g ? (inner + outer) / 2 : 0
        const [x, y] = point(ring, mid)
        const curved = compact && g > 0 && span >= 20
        const angle = g < 4 || curved ? 0 : mid + (mid < 0 ? 90 : -90)
        const [fill, edge] = branches[Math.floor(i * 4 / level.length)]
        const number = entry?.id ? String(level.length + i) : '–'
        return (
          <g key={`${g}-${i}`} {...(entry && action(entry))}>
            {entry && <title>{entry.detail}</title>}
            {g === 0 ? <circle className="cell" r={outer - 4} fill={COLORS.paper} stroke="var(--paper-dot)" strokeWidth={2} /> : <>
              <path className="cell" d={sector(inner, outer, start, start + span)} stroke={entry ? 'var(--background)' : 'var(--border)'} strokeWidth={entry ? 3 : 1.5} strokeDasharray={entry ? undefined : '5 5'} fill={!entry ? 'none' : g === 1 ? '#eee6d8' : fill} />
              {entry && g >= 2 && <path d={sector(outer - 6, outer - 2, start + 0.18, start + span - 0.18)} fill={edge} />}
            </>}
            {entry && curved && <g transform={`rotate(${mid})`}><ArcName entry={entry} g={g} radius={ring} span={span} /></g>}
            {entry && <g transform={`translate(${x} ${y}) rotate(${angle})`}>
              {!curved && <Caption entry={entry} generation={g} wide={levels.length === 3} compact={compact} />}
              <text className="fan-index" textAnchor="middle" dy=".34em" fill={COLORS.ink} transform={`rotate(${-angle})`} fontSize={Math.min(r * 0.072, ring * span / 95 || 32)} fontWeight={500}>{number}</text>
            </g>}
          </g>
        )
      }))}
    </svg>
  )
}
