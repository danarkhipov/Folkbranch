// The small pictures on the choices of the chart's look: each shows one thing (a line, a frame, a paper) drawn by the same
// code as the chart, with the rest of the look as it is now chosen.
import { faceAvatar, waitingAvatar } from '@/lib/avatar'
import { avatarHalf, avatarInk, avatarOutline, type AvatarInk, type AvatarStyle } from '@/lib/chart-avatar'
import { chartStyleOf, SEX_RINGS, type ChartLook } from '@/lib/chart-look'
import { offsetRoute, resolveChartStyle, routePath, type Pt } from '@/lib/graph/edge-paths'
import type { Person, Sex } from '@/lib/types'
import { sheetProps } from './chart-style'

const CLASSIC_LINE = '#736b5c', CLASSIC_UNION = '#736b5c', INK = '#2a2620'

/** A couple and two children, or one child when the way of the lines is what is shown. */
export function LinesPicture({ look, route = false }: { look: ChartLook; route?: boolean }) {
  const style = chartStyleOf(look), s = resolveChartStyle(style)
  const line = style.colors?.line ?? CLASSIC_LINE, union = style.colors?.union ?? CLASSIC_UNION
  const draw = (points: Pt[], corner = 5 * (s.round ?? 1)) => routePath({ points }, { lines: s.lines, corner })
  const across: Pt[] = [[16, 8], [60, 8]]
  const unions = s.doubleOffset ? [offsetRoute(across, s.doubleOffset), offsetRoute(across, -s.doubleOffset)] : [across]
  const down: Pt[][] = route
    ? [look.route === 'straight' ? [[38, 8], [38, 37]] : [[38, 8], [38, 22], [50, 22], [50, 37]]]
    : [[[38, 8], [38, 22], [17, 22], [17, 37]], [[38, 8], [38, 22], [59, 22], [59, 37]]]
  return (
    <svg viewBox="0 0 76 46" className="block h-auto w-full max-w-24">
      {down.map((p, i) => <path key={i} d={draw(p)} fill="none" stroke={line} strokeWidth={s.lineWidth} strokeLinecap="round" />)}
      {unions.map((p, i) => <path key={i} d={draw(p)} fill="none" stroke={union} strokeWidth={s.unionWidth} />)}
      {s.dotR > 0 && <circle cx={38} cy={8} r={s.dotR * 0.8} fill={style.colors?.dot ?? INK} />}
      {[[12, 8], [64, 8], ...down.map((p) => p.at(-1)!)].map(([cx, cy], i) => <circle key={i} cx={cx} cy={cy} r={5} fill="#cbbfa6" />)}
    </svg>
  )
}

const Ink = ({ inks }: { inks: AvatarInk[] }) => inks.map((p, i) => <path key={i} d={p.d} fill={p.fill ?? 'none'} stroke={p.stroke} strokeWidth={p.width} strokeDasharray={p.dash?.join(' ')} />)
const PLAIN: AvatarStyle = { shape: 'circle', ring: 2.5, mat: true, edge: 'none', color: null }

/** One portrait in its frame. `id` keeps the cut-outs of several pictures on one page apart. */
export function PortraitPicture({ look, sex = 'F', id, person }: { look: ChartLook; sex?: Sex; id: string; person?: Person }) {
  const style = chartStyleOf(look), a = style.avatar ?? PLAIN, r = avatarHalf(a)
  const { under, over } = avatarInk(a, a.color ?? SEX_RINGS[sex])
  return (
    <svg viewBox="-39 -39 78 78" className="block size-14">
      <Ink inks={under} />
      <clipPath id={id}><path d={avatarOutline(a)} /></clipPath>
      <image href={person ? faceAvatar(person, style.faces) : waitingAvatar(sex)} x={-r} y={-r} width={2 * r} height={2 * r} clipPath={`url(#${id})`} />
      <Ink inks={over} />
    </svg>
  )
}

export function PaperPicture({ look }: { look: ChartLook }) {
  return <span {...sheetProps(chartStyleOf(look).sheet)} className="look-sheet block h-16 w-full rounded-md border border-ink/10" />
}

/** A whole look in one tile: its paper, its lines and two portraits. */
export function LookPicture({ look, id }: { look: ChartLook; id: string }) {
  return (
    <span {...sheetProps(chartStyleOf(look).sheet)} className="look-sheet flex h-20 w-full items-center justify-center rounded-md border border-ink/10">
      <span className="w-12 flex-none [&_svg]:size-12"><PortraitPicture look={look} sex="M" id={`${id}-m`} /></span>
      <span className="w-14 flex-none"><LinesPicture look={look} /></span>
    </span>
  )
}
