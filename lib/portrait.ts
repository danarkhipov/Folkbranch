// A person's portrait cut to a square, for the printed chart and its picture. Browser only.
import { avatarUrl } from './client'
import { faceAvatar } from './avatar'
import { COLORS } from './chart-style'
import type { FaceKind } from './graph/edge-paths'
import type { Person } from './types'

/** Where a person's portrait comes from: their photo, or the avatar drawn for them. Two portraits are the same only when this is. */
export const portraitSource = (p: Person, photo = true, faces?: FaceKind) => (photo && (p.avatarMediaId || !faces) ? avatarUrl(p) : faceAvatar(p, faces))

/**
 * A square of `px`. A drawn avatar is a square SVG whose reported size is not its own: drawn whole.
 * `turn` is awaited between loading and drawing: photos load several at once, but are drawn one at a time.
 */
export async function squarePortrait(p: Person, px: number, photo = true, turn?: () => Promise<void>, faces?: FaceKind) {
  const img = new Image()
  img.src = portraitSource(p, photo, faces)
  await img.decode()
  await turn?.()
  const c = document.createElement('canvas')
  c.width = c.height = px
  const x = c.getContext('2d')!
  x.fillStyle = COLORS.avatarBack
  x.fillRect(0, 0, px, px)
  if (img.src.startsWith('data:image/svg') || !img.naturalWidth || !img.naturalHeight) x.drawImage(img, 0, 0, px, px)
  else {
    const side = Math.min(img.naturalWidth, img.naturalHeight)
    x.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, px, px)
  }
  return c
}
