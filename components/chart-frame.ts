// The chart's style as the screen takes it: CSS variables on the element that holds the cards and lines, read by
// app/globals.css. What the archive did not change has no variable, and the stylesheet's own value stands.
import { avatarBox, avatarEdgeUrl, avatarHalf, matWidth } from '@/lib/chart-avatar'
import { SEX_RINGS } from '@/lib/chart-look'
import { chartCssVars, type ResolvedChartStyle } from '@/lib/graph/edge-paths'

export function frameProps(style: ResolvedChartStyle): { style: React.CSSProperties; 'data-edge'?: string } {
  const vars: Record<string, string> = chartCssVars(style)
  const a = style.avatar
  if (!a) return { style: vars }
  const box = avatarBox(a), half = avatarHalf(a), patterned = a.edge !== 'none'
  const edge = (sex: keyof typeof SEX_RINGS) => avatarEdgeUrl(a, a.color ?? SEX_RINGS[sex])
  Object.assign(vars, {
    '--ava-w': `${2 * box.hw}px`, '--ava-h': `${2 * half}px`, '--ava-r': box.r === Infinity ? '50%' : `${box.r}px`,
    '--ava-mt': `${34 - half}px`, '--ava-mb': `${30 - half}px`,
    '--ring-w': `${a.ring}px`,
    // With a pattern the mat is part of its picture.
    '--mat-w': `${patterned ? 0 : matWidth(a)}px`,
    ...(a.mat && !patterned ? {} : { '--lift': '0' }),
    ...(a.color && { '--frame-c': a.color }),
    ...(patterned && { '--edge-M': edge('M'), '--edge-F': edge('F'), '--edge-U': edge('U') }),
  })
  return { style: vars, ...(patterned && { 'data-edge': a.edge }) }
}
