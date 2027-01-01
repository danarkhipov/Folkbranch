import { describe, expect, it } from 'vitest'
import { inFunnel, placeList, type Box } from '@/components/genogram/marker-place'

const box = (left: number, top: number, w: number, h: number): Box => ({ left, top, right: left + w, bottom: top + h })
/** A card: 156 wide with a 60 portrait, its badge at the right shoulder. */
const card = (x: number, y: number) => ({ person: box(x, y - 26, 156, 170), badge: box(x + 97, y - 12, 60, 24), face: box(x + 48, y + 4, 60, 60) })
const area = box(8, 60, 1300, 780)
const place = (who: ReturnType<typeof card>, others: ReturnType<typeof card>[] = [], given: { area?: Box; tall?: number } = {}) => {
  const at = placeList({ person: who.person, badge: who.badge, area: given.area ?? area, badges: others.map((o) => o.badge), faces: others.map((o) => o.face), maxHeight: 420, measure: () => given.tall ?? 180 })
  return { ...at, box: box(at.left, at.top, at.width, at.maxHeight) }
}
const meets = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

describe('where a marker list stands', () => {
  it('right of the person, level with the badge, when nothing is there', () => {
    const who = card(500, 300)
    expect(place(who)).toMatchObject({ side: 'right', left: who.person.right + 10, top: who.badge.top })
  })
  it('left when the partner is on the right', () => expect(place(card(500, 300), [card(660, 300)]).side).toBe('left'))
  it('between two neighbours it stays beside the person and drops off their badges', () => {
    const who = card(500, 300), others = [card(340, 300), card(660, 300)]
    const at = place(who, others)
    expect(['left', 'right']).toContain(at.side)
    expect(others.some((o) => meets(at.box, o.badge))).toBe(false)
    expect(Math.min(at.box.bottom, who.person.bottom) - Math.max(at.box.top, who.person.top)).toBeGreaterThanOrEqual(32)
  })
  it('a long list ends above the badge of the row under it, and scrolls', () => {
    const who = card(500, 200), under = card(300, 470), at = place(who, [card(660, 200), under], { tall: 420 })
    expect(at.side).toBe('left')
    expect(meets(at.box, under.badge)).toBe(false)
    expect(at.maxHeight).toBeGreaterThanOrEqual(200)
  })
  it('narrows to fit beside the person before it goes under them', () => {
    const who = card(300, 300)
    expect(place(who, [], { area: box(200, 60, 520, 780) })).toMatchObject({ side: 'right', width: 254 })
  })
  it('a narrow window: under the person, or over when there is no room below', () => {
    const narrow = box(8, 60, 374, 700)
    expect(place(card(110, 200), [], { area: narrow }).side).toBe('below')
    expect(place(card(110, 600), [], { area: narrow }).side).toBe('above')
  })
  it('never over its person, always inside the free area, wherever the person is', () => {
    for (let x = 8; x < 1150; x += 57) for (let y = 90; y < 690; y += 43) for (const tall of [90, 180, 420]) {
      const who = card(x, y), at = place(who, [card(x + 170, y), card(x - 170, y), card(x, y + 220)], { tall })
      expect(meets(at.box, who.person), `${x},${y},${tall}`).toBe(false)
      expect(at.box.left >= area.left && at.box.right <= area.right && at.box.top >= area.top && at.box.bottom <= area.bottom, `${x},${y},${tall}`).toBe(true)
    }
  })
})

describe('the way from the badge to the list', () => {
  const list = box(100, 100, 300, 200)
  it('is the funnel between them, on any side', () => {
    expect(inFunnel({ x: 450, y: 160 }, { x: 560, y: 120 }, list)).toBe(true)
    expect(inFunnel({ x: 450, y: 60 }, { x: 560, y: 120 }, list)).toBe(false)
    expect(inFunnel({ x: 600, y: 130 }, { x: 560, y: 120 }, list)).toBe(false)
    expect(inFunnel({ x: 40, y: 200 }, { x: 10, y: 200 }, list)).toBe(true)
    expect(inFunnel({ x: 250, y: 60 }, { x: 240, y: 20 }, list)).toBe(true)
  })
})
