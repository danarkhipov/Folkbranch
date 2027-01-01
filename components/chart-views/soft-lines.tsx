import type { SoftLine } from '@/lib/graph/crossed-plates'

/** A blur of 5 units as five strokes laid over one another: where each ends, a bell of that width is down to .9, .7, .5, .3 and .1. */
const BLUR = 5, REACHES = [.9, .7, .5, .3, .1].map((share) => +(BLUR * Math.sqrt(-2 * Math.log(share))).toFixed(1))
/** How much of what is behind it the glass lets through, and how much of these lines the veil over them does (--veil-soft in
 *  styles/card-words-tools.css). The veil lets them be drawn stronger: Safari rounds a stroke of one per cent to another hue,
 *  and to fade them all as one picture cost it a tenth of every frame. */
const THROUGH = .4, UNDER_VEIL = .2

/** The lines behind a name as frosted glass would show them, drawn on the plate under its words. Plain strokes, not a
 *  backdrop filter: that is a layer for each name, so a crowded chart dropped frames and Safari drew the whole family again at a zoom. */
export const SoftLines = ({ lines }: { lines: readonly SoftLine[] }) => (
  <svg className="soft" aria-hidden="true"><svg x="50%" overflow="visible">
    {lines.map(({ look, ink, d }) => <g key={look + ink} className={look} strokeOpacity={+(THROUGH / UNDER_VEIL * ink / (BLUR * Math.sqrt(2 * Math.PI)) / REACHES.length).toFixed(4)}>
      {REACHES.map((r) => <path key={r} d={d} strokeWidth={2 * r} />)}
    </g>)}
  </svg></svg>
)
