// The sizes a portrait is kept in, shared by the server that cuts them and the chart that chooses one. In px of the side.
export const AVATAR_SIZES = [32, 64, 128, 256, 512] as const
export type AvatarSize = (typeof AVATAR_SIZES)[number]

/** A size asked for in an address, or undefined: anything not on the list is the one size there always was. */
export const avatarSize = (asked: string | null | undefined): AvatarSize | undefined => AVATAR_SIZES.find((s) => String(s) === asked)

/** Zooming a little past a size does not bring the next one at once: up to this much larger is still sharp enough. */
const STRETCH = 1.15

/** The smallest kept size that looks sharp at `px` pixels of the screen. */
export const sizeFor = (px: number): AvatarSize => AVATAR_SIZES.find((s) => s * STRETCH >= px) ?? 512

/**
 * Which size to ask for, or null while the best one here will do. A bigger one than needed is kept, never asked for again
 * smaller: going back and forth over one zoom costs nothing.
 */
export const betterSize = (px: number, best: number | undefined): AvatarSize | null => {
  const want = sizeFor(px)
  return best === undefined || best < want ? want : null
}
