// The printed legend as SVG, for the print dialog's preview: the same list of things to draw that the PDF and the
// picture are made from (lib/legend-layout.ts), so the preview shows what will be printed.
import { COLORS, MARK_ICON, MARK_R, pictureUrl } from '@/lib/chart-style'
import { boxPath, KEY_BOX, type LaidOutLegend, type LegendOp } from '@/lib/legend-layout'

const TEXT = { ink: COLORS.ink, soft: COLORS.soft, accent: COLORS.accent, faint: COLORS.soft }
const FAMILY = { serif: '"FB Serif", Georgia, serif', sans: '"FB Sans", system-ui, sans-serif', bold: '"FB Sans", system-ui, sans-serif' }

function Op({ op }: { op: LegendOp }) {
  if (op.k === 'box') return <path d={boxPath(op.x, op.y, op.w, op.h, op.r)} fill={KEY_BOX.fill} stroke={KEY_BOX.stroke} strokeWidth={op.r / 8} data-legend-box />
  if (op.k === 'text') return <text x={op.x} y={op.y} fontSize={op.size} fontFamily={FAMILY[op.face]} fontWeight={op.face === 'sans' ? 400 : 600} fill={TEXT[op.color]} data-legend-text>{op.text}</text>
  if (op.k === 'dot') return <circle cx={op.x} cy={op.y} r={op.r} fill={op.color} />
  if (op.k === 'marker') {
    const m = op.mark, size = (MARK_ICON / MARK_R) * op.r
    return (
      <g data-legend-marker>
        <circle cx={op.x} cy={op.y} r={op.r} fill={m.bg} stroke={m.border} strokeWidth={op.r / 11} />
        {m.picture
          ? <image href={pictureUrl(m.picture)} x={op.x - size / 2} y={op.y - size / 2} width={size} height={size} />
          : <g transform={`translate(${op.x - size / 2} ${op.y - size / 2}) scale(${size / 24})`} fill="none" stroke={m.fg} strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round">{m.paths.map((d, i) => <path key={i} d={d} />)}</g>}
      </g>
    )
  }
  return (
    <g transform={`translate(${op.x} ${op.y}) scale(${op.scale}) translate(${-op.origin[0]} ${-op.origin[1]})`} data-legend-swatch>
      {op.shapes.map((sh, i) => <path key={i} d={sh.d} fill={sh.fill ?? 'none'} stroke={sh.stroke} strokeWidth={sh.width} strokeDasharray={sh.dash?.join(' ')} strokeLinecap="round" strokeLinejoin="round" />)}
    </g>
  )
}

/** The legend with its top left corner at x, y, one legend unit being `unit` units of the surrounding drawing. */
export function LegendSvg({ legend, x, y, unit }: { legend: LaidOutLegend; x: number; y: number; unit: number }) {
  return (
    <g data-print="legend" transform={`translate(${x} ${y}) scale(${unit})`}>
      {legend.ops.map((op, i) => <Op key={i} op={op} />)}
    </g>
  )
}
