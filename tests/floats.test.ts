// One floating thing at a time (lib/floats.ts): who closes whom. In the browser: tests/ui/one-float.mjs.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { closeFloats, closeFloatsFor, knowFloat, makeFloat, openFloat, otherFloatOpen, type Float } from '../lib/floats'

let press: (e: { target: unknown }) => void
const page = { documentElement: {}, body: { style: { pointerEvents: '' } } }
/** A press on a part marked as `mark`'s (or on nothing marked), which `is` one of the named elements. */
const pressOn = (mark?: Float, is = '') => press({ target: { closest: (sel: string) => (sel === '[data-float]' ? (mark ? { dataset: { float: mark.id } } : null) : sel === is ? {} : null) } })

beforeAll(() => {
  vi.stubGlobal('window', { addEventListener: (_: string, handler: typeof press) => { press = handler } })
  vi.stubGlobal('document', page)
})

const made: (() => void)[] = []
/** A float as a component holds it: known from the start, open when `up()` is called. */
function float(id: string, parent: Float | null = null, extra: { inside?: (t: Element) => boolean; name?: string; underWindow?: boolean } = {}) {
  let open = false
  let release = () => {}
  const node = makeFloat(id, { parent, inside: extra.inside, close: () => { open = false; release() } }, { name: extra.name, underWindow: extra.underWindow })
  made.push(knowFloat(node))
  return Object.assign(node, { up: () => { open = true; release = openFloat(node) }, isOpen: () => open })
}
const openOnes = (...all: ReturnType<typeof float>[]) => all.filter((f) => f.isOpen()).map((f) => f.id)

afterEach(() => { closeFloats(); made.splice(0).forEach((forget) => forget()) })

describe('floating things', () => {
  it('one at a time: opening another closes the one before and says the others did it', () => {
    const a = float('a'), b = float('b')
    a.up(); b.up()
    expect(openOnes(a, b)).toEqual(['b'])
    expect([a.dismissed, b.dismissed]).toEqual([true, false])
    a.up()
    expect(openOnes(a, b)).toEqual(['a'])
    expect(a.dismissed).toBe(false)
  })

  it('what opens from inside one keeps it, whichever of the two is told of first', () => {
    const list = float('list'), choice = float('choice', list), other = float('other')
    list.up(); choice.up()
    expect(openOnes(list, choice, other)).toEqual(['list', 'choice'])
    other.up()
    expect(openOnes(list, choice, other)).toEqual(['other'])
    // A child that mounts before its parent says it is open (effects run children first).
    choice.up(); list.up()
    expect(openOnes(list, choice, other)).toEqual(['list', 'choice'])
  })

  it('a press closes what it is not inside of: its own parts, its child’s parts and what it names keep it', () => {
    const list = float('list', null, { inside: (t) => !!t.closest('.badge') }), choice = float('choice', list)
    list.up(); choice.up()
    pressOn(choice)
    expect(openOnes(list, choice)).toEqual(['list', 'choice'])
    pressOn(list)
    expect(openOnes(list, choice)).toEqual(['list'])
    pressOn(undefined, '.badge')
    expect(openOnes(list)).toEqual(['list'])
    pressOn()
    expect(openOnes(list)).toEqual([])
  })

  it('a press that a modal list takes for itself (it lands on the page) leaves what the list was opened from', () => {
    const list = float('list')
    list.up()
    page.body.style.pointerEvents = 'none'
    press({ target: Object.assign(page.body, { closest: () => null }) })
    expect(list.isOpen()).toBe(true)
    page.body.style.pointerEvents = ''
    press({ target: page.body })
    expect(list.isOpen()).toBe(false)
  })

  it('a window keeps what it was opened from and a bar that waits for it, and closes the rest', () => {
    const bar = float('bar', null, { underWindow: true })
    bar.up()
    closeFloatsFor(null)
    expect(bar.isOpen()).toBe(true)
    const menu = float('menu')
    menu.up()
    expect(openOnes(bar, menu)).toEqual(['menu'])
    closeFloatsFor(menu)
    expect(menu.isOpen()).toBe(true)
    closeFloatsFor(null)
    expect(menu.isOpen()).toBe(false)
  })

  it('a list under a resting mouse asks first: only another kind of thing holds it back', () => {
    const marks = float('marks', null, { name: 'marks' }), popover = float('popover')
    marks.up()
    expect(otherFloatOpen('marks')).toBe(false)
    popover.up()
    expect(otherFloatOpen('marks')).toBe(true)
  })
})
