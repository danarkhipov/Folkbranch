// How wide a name is drawn, for the room it takes on the map.
let measurer: CanvasRenderingContext2D | null = null
const widths = new Map<string, number>()
/** How wide a text is drawn in a font, so its box is true; remembered, since the same names come back every year. */
export function textWidth(text: string, font: string): number {
  const key = `${font}|${text}`
  let w = widths.get(key)
  if (w !== undefined) return w
  measurer ??= document.createElement('canvas').getContext('2d')
  if (!measurer) return text.length * 6.4
  measurer.font = font
  w = measurer.measureText(text).width
  if (widths.size > 4000) widths.clear()
  widths.set(key, w)
  return w
}
