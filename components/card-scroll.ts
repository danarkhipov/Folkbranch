/**
 * What scrolls up and down under `el`, a box inside the card: the box itself, or on a phone the whole card (globals.css, "The card on a
 * phone"), whose tabs then stand over the top of what scrolls.
 */
export function scrollerOf(el: HTMLElement): { box: HTMLElement; over: number } {
  const card = el.closest<HTMLElement>('aside.panel')
  if (!card || /auto|scroll/.test(getComputedStyle(el).overflowY)) return { box: el, over: 0 }
  const tabs = card.querySelector<HTMLElement>('.panel-tabstrip')
  return { box: card, over: tabs && getComputedStyle(tabs).position === 'sticky' ? tabs.offsetHeight : 0 }
}

/** New content under the tabs of a card that scrolls as a whole: it is read from its start, and the tabs stay where they are. */
export function toTabs(card: HTMLElement | null | undefined) {
  const head = card?.querySelector<HTMLElement>('.person-card-header')
  if (card && head && card.scrollTop > head.offsetHeight) card.scrollTop = head.offsetHeight
}
