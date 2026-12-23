// The opened marker catalogue: cards side by side with no hole under a short column. CSS columns cannot balance cards of
// such different heights, so each card gets its column by its measured height and the last card of a column is drawn down
// to the common bottom edge. The cards stay where they are in the page, so their reading order is the catalogue's.
;(() => {
  const rail = document.getElementById('badges')
  if (!rail) return
  const cards = [...rail.querySelectorAll('.badgeTopic')]
  let width = 0

  // The assignment whose tallest column is lowest. The first card stays top left.
  const split = (heights, columns) => {
    const sums = Array(columns).fill(0)
    const now = []
    let best = Infinity
    let chosen = []
    const place = (i) => {
      if (i === heights.length) {
        const tall = Math.max(...sums)
        if (tall < best) { best = tall; chosen = [...now] }
        return
      }
      const tried = new Set()
      for (let c = 0; c < (i ? columns : 1); c++) {
        // Columns of the same height are interchangeable.
        if (tried.has(sums[c]) || sums[c] + heights[i] >= best) continue
        tried.add(sums[c])
        sums[c] += heights[i]
        now[i] = c
        place(i + 1)
        sums[c] -= heights[i]
      }
    }
    place(0)
    return chosen
  }

  const pack = () => {
    rail.classList.remove('packed')
    for (const card of cards) card.style.gridArea = ''
    width = rail.clientWidth
    if (!rail.classList.contains('expanded')) return
    // The style sheet says how many columns this width has.
    const columns = parseInt(getComputedStyle(rail).columnCount, 10)
    if (!(columns > 1)) return
    rail.style.setProperty('--packed-columns', columns)
    rail.classList.add('packed')
    const gap = parseFloat(getComputedStyle(cards[0]).marginBottom)
    // Measured at their own height, before any card is stretched.
    rail.classList.add('measuring')
    const heights = cards.map((card) => Math.ceil(card.getBoundingClientRect().height) + gap)
    rail.classList.remove('measuring')
    const column = split(heights, columns)
    const used = Array(columns).fill(0)
    const start = cards.map((_, i) => {
      const at = used[column[i]]
      used[column[i]] += heights[i]
      return at
    })
    const bottom = Math.max(...used)
    cards.forEach((card, i) => {
      const last = !column.includes(column[i], i + 1)
      card.style.gridArea = `${start[i] + 1} / ${column[i] + 1} / span ${last ? bottom - start[i] : heights[i]}`
    })
  }

  new MutationObserver((changes) => {
    // pack() sets its own classes: only opening and closing start it again.
    if (changes.some((c) => c.oldValue?.split(' ').includes('expanded') !== rail.classList.contains('expanded'))) pack()
  }).observe(rail, { attributeFilter: ['class'], attributeOldValue: true })
  new ResizeObserver(() => { if (rail.clientWidth !== width) pack() }).observe(rail)
  document.fonts.ready.then(pack)
})()
