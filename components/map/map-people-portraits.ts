// Portraits are put in a few at a time: hundreds decoded at once held the first zoom for seconds.
export function portraitQueue(avatar: (id: string) => string) {
  const portraits: [HTMLImageElement, string][] = []
  let asked = false
  return function later(img: HTMLImageElement, id: string) {
    img.decoding = 'async'
    portraits.push([img, id])
    if (asked) return
    asked = true
    const idle = (fn: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 200 }) : setTimeout(fn, 16))
    const slice = () => {
      // Forty at a time between frames, the ones on screen first as they were made.
      for (const [im, who] of portraits.splice(0, 40)) im.src = avatar(who)
      if (portraits.length) idle(slice)
      else asked = false
    }
    idle(slice)
  }
}
