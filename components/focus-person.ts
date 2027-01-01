/**
 * The keyboard goes to a person: their card on the chart, once it is there (the chart puts cards on the page a few at a
 * time), or on a phone the open card's panel, which covers the chart.
 */
export function focusPerson(id: string, tries = 40) {
  const card = document.querySelector<HTMLElement>(`.pcard[data-person="${CSS.escape(id)}"] .card-main`)
  const target = (window.innerWidth <= 640 ? document.querySelector<HTMLElement>('aside.panel') : null) ?? card
  if (target) target.focus({ preventScroll: true })
  else if (tries) requestAnimationFrame(() => focusPerson(id, tries - 1))
}
