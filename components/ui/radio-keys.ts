/**
 * Arrow keys, Home and End move the choice within a group of radio buttons, which the Tab key enters once, at the chosen
 * one (give that one `tabIndex={0}`, the rest -1): in a grid, up and down go a row at a time. Put it on the group.
 */
export function radioKeys(ev: React.KeyboardEvent<HTMLElement>) {
  const items = [...ev.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]:not(:disabled)')]
  const at = items.indexOf(ev.target as HTMLElement)
  if (at < 0) return
  const columns = Math.max(1, items.filter((b) => b.offsetTop === items[0].offsetTop).length)
  const to = { ArrowRight: at + 1, ArrowLeft: at - 1, ArrowDown: at + columns, ArrowUp: at - columns, Home: 0, End: items.length - 1 }[ev.key]
  if (to === undefined) return
  ev.preventDefault()
  const next = items[Math.min(items.length - 1, Math.max(0, to))]
  next.focus()
  next.click()
}
