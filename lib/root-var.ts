// A custom property on the page's root is inherited by every element, so changing it restyles the whole page: a few
// milliseconds for a small chart, over a hundred on a large one with a slow processor. The bars publish how much room they
// take this way, and they change as a person's card opens, in the middle of the chart's move to that person. While the chart
// still holds a great many cards (it drops those it leaves once the move is over) a change waits for that; it never waits
// for a first value, and never longer than SETTLE_MS.
const SETTLE_MS = 1100
const BIG = 120
const timers = new Map<string, ReturnType<typeof setTimeout>>()

const chartIsBig = () => (document.querySelector('.world')?.childElementCount ?? 0) >= BIG

export function setRootVar(name: string, value: string) {
  const root = document.documentElement
  clearTimeout(timers.get(name))
  timers.delete(name)
  const now = root.style.getPropertyValue(name)
  if (now === value) return
  if (!now || !chartIsBig()) return root.style.setProperty(name, value)
  timers.set(name, setTimeout(() => { timers.delete(name); root.style.setProperty(name, value) }, SETTLE_MS))
}

export function removeRootVar(name: string) {
  clearTimeout(timers.get(name))
  timers.delete(name)
  document.documentElement.style.removeProperty(name)
}
