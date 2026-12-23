// The quieter colours of those who have died, put into the picture itself. It used to be a CSS filter on every face of the
// chart, saturate(.5) sepia(.15): a browser works a filter out anew for each picture each time the chart is drawn, and on an
// iPad a hundred of them took most of every step of a zoom. The same arithmetic here, done once.

type Row = [number, number, number]
export type Matrix = [Row, Row, Row]

const saturate = (s: number): Matrix => [
  [0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s],
  [0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s],
  [0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s],
]
const sepia = (a: number): Matrix => {
  const t = 1 - a
  return [
    [0.393 + 0.607 * t, 0.769 - 0.769 * t, 0.189 - 0.189 * t],
    [0.349 - 0.349 * t, 0.686 + 0.314 * t, 0.168 - 0.168 * t],
    [0.272 - 0.272 * t, 0.534 - 0.534 * t, 0.131 + 0.869 * t],
  ]
}
const times = (a: Matrix, b: Matrix) => a.map((row) => [0, 1, 2].map((j) => row[0] * b[0][j] + row[1] * b[1][j] + row[2] * b[2][j])) as Matrix

/** What the CSS filter saturate(.5) sepia(.15) does to a colour (Filter Effects, 9). */
export const PAST: Matrix = times(sepia(0.15), saturate(0.5))

/** A colour, #rrggbb, as it was drawn under that filter. */
export function pastColour(hex: string) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  return '#' + PAST.map((r) => Math.max(0, Math.min(255, Math.round(r[0] * c[0] + r[1] * c[1] + r[2] * c[2]))).toString(16).padStart(2, '0')).join('')
}

const toned = new Map<string, string>()
/** A drawn portrait (lib/avatar.ts) in the colours of the past. */
export function pastPortrait(uri: string) {
  let out = toned.get(uri)
  if (!out) { out = uri.replace(/%23([0-9a-f]{6})(?![0-9a-f])/gi, (_, hex: string) => encodeURIComponent(pastColour(`#${hex}`))); toned.set(uri, out) }
  return out
}
