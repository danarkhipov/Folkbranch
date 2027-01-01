// Portraits already cut and decoded, kept by a preview that is drawn again and again. Each drawing takes copies: what goes
// to the drawing's worker is handed over for good (render.ts), the kept one stays.

/** Lets a picture's memory go at once: a browser may take minutes to notice that nobody uses it. */
export function letGo(picture: unknown) {
  if (typeof ImageBitmap !== 'undefined' && picture instanceof ImageBitmap) picture.close()
}

/** How much is kept, in pixels: a close-up asks for portraits at several sizes, and none is kept for ever. */
const ROOM = 32_000_000

export function createPortraitCache() {
  const kept = new Map<string, { made: Promise<ImageBitmap>; pixels: number }>()
  const drop = (key: string) => {
    void kept.get(key)?.made.then(letGo, () => undefined)
    kept.delete(key)
  }
  /** The oldest go first: a Map keeps the order it was filled in, and a portrait used again is moved to the end. */
  function trim(newest: string) {
    let total = 0
    for (const { pixels } of kept.values()) total += pixels
    for (const [key, { pixels }] of [...kept]) {
      if (total <= ROOM) break
      if (key === newest) continue
      total -= pixels
      drop(key)
    }
  }
  return {
    /** A copy of the portrait under `key`, `px` a side, made when there is none. */
    async copy(key: string, px: number, make: () => Promise<ImageBitmap>): Promise<ImageBitmap> {
      const found = kept.get(key)
      const one = found ?? { made: make(), pixels: px * px }
      kept.delete(key)
      kept.set(key, one)
      trim(key)
      try {
        // Asked for in the same step that finds it: whoever trims it later closes it after this copy is taken.
        return await one.made.then((bitmap) => createImageBitmap(bitmap))
      } catch (e) {
        if (kept.get(key) === one) kept.delete(key)
        // Begun by a drawing that was cancelled since, and cancelled with it: this one makes its own.
        if (found) return this.copy(key, px, make)
        throw e
      }
    },
    count: () => kept.size,
    clear() { for (const key of [...kept.keys()]) drop(key) },
  }
}
export type PortraitCache = ReturnType<typeof createPortraitCache>
