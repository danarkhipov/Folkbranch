// How big things are on the chart. The fonts themselves are in globals.css (.pcard); printing will measure text with
// its own fonts and pass the numbers in, so the sizes live apart from the layout that uses them.
import type { Person } from '../types'

export const CARD_W = 156
/** Allow an 8px gap even at the lowest readable zoom (178 − 8 / 0.25), plus room for the ring. */
export const CAPTION_W = 144
export const CARD_H = 121
export const AVATAR_CY = 34
export const AVATAR_R = 30
/** Partners stand further apart than a caption is wide, so the line down from their dot is never under a name. */
export const PITCH = 178

/** Lines end here, behind the caption's opaque background, which cuts them off at the text. */
export const UNDER_CAPTION = AVATAR_CY + AVATAR_R + 18
const NAME_CHARS = 14
/** A longer name is cut after this many lines on the chart (the whole name shows on hover and in the panel), so no caption can run into the lines and rows below it. */
const NAME_LINES = 3
// All at the largest size captions reach when the chart is zoomed out.
const TEXT_LINE = 24
const YEAR_LINE = 23
/** A relation label such as "ваша троюродная прабабушка" wraps within its column, onto three lines at most (the font grows as the chart zooms out), so it never runs into a neighbour. */
export const BADGE_SPACE = 88

/** How many lines a text takes when it wraps by words. */
function wrappedLines(text: string, width: number) {
  let lines = 1, used = 0
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (used && used + 1 + word.length > width) { lines++; used = word.length }
    else used += (used ? 1 : 0) + word.length
    // A word wider than the caption is broken across lines.
    while (used > width) { lines++; used -= width }
  }
  return lines
}
/** On paper the captions stay at one size, carry no relation label, and may be narrower: the same family takes less room. */
export const PRINT_PITCH = 128
export const PRINT_GAP = 8
const PRINT_NAME_CHARS = 11
const PRINT_NAME_LINE = 19
const PRINT_YEAR_LINE = 18

/** Reserve the portrait gap and both insets, then one date row including its gap.
 * Screen labels grow up to 1.3 times their size. Paper has no kinship badges. */
export function cardHeight(p: Person | undefined, print = false) {
  const name = p ? `${p.givenName ?? ''} ${p.surname ?? ''}` : ''
  const lines = wrappedLines(name, print ? PRINT_NAME_CHARS : NAME_CHARS)
  const top = AVATAR_CY + AVATAR_R
  if (print) return top + 21 + lines * PRINT_NAME_LINE + PRINT_YEAR_LINE
  const plate = Math.ceil(10 * 1.3) + 8 + 3 + Math.min(NAME_LINES, lines) * TEXT_LINE + YEAR_LINE
  // Keep the space below the plate clear even before a relationship appears.
  return top + plate + BADGE_SPACE
}
