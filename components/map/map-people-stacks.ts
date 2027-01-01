// One layout of the faces: who stands where, towns that touch sharing a stack or spreading into a ring, travellers
// apart, and the names on the side with room.
import type * as Leaflet from 'leaflet'
import { canRing, fanOffset, FAN_PX, ringOffset, stackShift, stackSpots, namedFace, type Box, type Spot, type Taken } from '@/lib/map/map-layout'
import { clipPlace, sinceAt, type Position, type Track } from '@/lib/map/map-timeline'
import { anchor, lead, offset, place, R, setFlag, setLabel, setSide, setText, setZ, sides, yieldTo, type Face, type Side } from './map-people-face'

/** At most this many faces fan out at one spot; the rest are counted in the label. */
const STACK = 3
/** How far each face of a stack fans out to the right, in pixels. */
export const FAN = FAN_PX
const RING_MAX = 16
/** Up to this many people on their way at once, each keeps a name even when it must go over another mark. */
const KEPT_NAMES = 6

/** What one layout reads and writes of the layer. */
export interface LayState {
  map: Leaflet.Map
  faces: Map<string, Face>
  font: string
  focusId: string | null
  kin: Set<string> | null
  concerned: Set<string> | null
  stacks: Map<string, string>
  stackOf: Map<string, { lat: number; lon: number; ids: string[] }>
  opts: { t: (k: string) => string; date: (v: string) => string; people: (n: number) => string }
}
export interface Spots { lat: number; lon: number; ids: string[] }
export interface Traveller { id: string; pos: Position }
export interface Named { f: Face; x: number; y: number }
export interface StackLabel extends Named { prefer: Side[]; size: number }
export type TabStop = { id: string; x: number; y: number }

/** Each person's face, shown or taken away, with what it says; the standing ones gathered by the point they stand on. */
export function readSpots(s: LayState, tracks: Track[], positions: Map<string, Position | null>, show: (id: string, name: string) => Face, hide: (f: Face) => void) {
  const spots = new Map<string, Spots>()
  const travellers: Traveller[] = []
  for (const tr of tracks) {
    const pos = positions.get(tr.personId)
    const f = s.faces.get(tr.personId)
    if (!pos) { if (f?.shown) hide(f); continue }
    const face = show(tr.personId, tr.name)
    setFlag(face, 'moving', !!pos.leg)
    if (!face.moving) yieldTo(face, false)
    const t = s.opts.t
    setFlag(face, 'unsure', pos.after !== undefined)
    setFlag(face, 'gone', !!pos.gone)
    const at = pos.moving ? `${clipPlace(pos.at.place)} → ${clipPlace(pos.moving.place)} (${s.opts.date(pos.moving.date)})` : `${clipPlace(pos.at.place)} · ${pos.at.what}, ${s.opts.date(pos.at.date)}${pos.after !== undefined ? ` · ${t('whereabouts after that unknown')}` : ''}`
    if (face.at !== at) { face.at = at; face.where.textContent = at }
    setFlag(face, 'focused', tr.personId === s.focusId)
    setFlag(face, 'kin', !!s.kin?.has(tr.personId))
    setFlag(face, 'concerned', !!s.concerned?.has(tr.personId))
    setLabel(face, pos.moving ? `${tr.name}, ${pos.at.place} → ${pos.moving.place}`
      : pos.after !== undefined ? `${tr.name}, ${pos.at.place} ${sinceAt(tr, pos)}–${pos.after}, ${t('whereabouts after that unknown')}`
        : `${tr.name}, ${pos.at.place}, ${t('since')} ${sinceAt(tr, pos)}`)
    // Travellers, and the person followed, stand on their own spot, apart from any stack, and are always named.
    if (pos.leg || tr.personId === s.focusId) { travellers.push({ id: tr.personId, pos }); continue }
    const key = `${pos.lat},${pos.lon}`
    const spot = spots.get(key) ?? spots.set(key, { lat: pos.lat, lon: pos.lon, ids: [] }).get(key)!
    spot.ids.push(tr.personId)
  }
  return { spots, travellers }
}

/** Towns that touch on screen share one stack, standing on the busiest of them: its faces fanned, or spread in a ring. */
export function layStacks(s: LayState, { spots, ring, focusSpot, names, where, both, order, labels }: { spots: Map<string, Spots>; ring: boolean; focusSpot: string | null; names: Map<string, string>; where: Map<string, string>; both: (b: Box) => void; order: TabStop[]; labels: StackLabel[] }) {
  const m = s.map
  const list: Spot[] = [...spots].map(([key, spot]) => { const p = m.latLngToContainerPoint([spot.lat, spot.lon]); return { key, x: p.x, y: p.y, n: spot.ids.length } })
  s.stacks = stackSpots(list, s.stacks)
  const groups = new Map<string, string[]>()
  for (const spot of list.sort((a, b) => b.n - a.n)) {
    const at = s.stacks.get(spot.key)!
    groups.set(at, [...(groups.get(at) ?? []), ...spots.get(spot.key)!.ids])
  }
  // In story focus the relatives it names go to the top of their stack, where they show in full ink.
  const named = s.concerned
  if (named) for (const ids of groups.values()) ids.sort((a, b) => Number(named.has(b)) - Number(named.has(a)))
  s.stackOf.clear()
  const point = new Map(list.map((s) => [s.key, s]))
  const anchors = [...groups.keys()].map((k) => point.get(k)!)
  for (const [at, ids] of groups) {
    const spot = spots.get(at)!, p = point.get(at)!
    const spread = ring && canRing(ids.length, p, anchors.filter((o) => o !== p), RING_MAX)
    const shift = stackShift(at === focusSpot, spread, FAN)
    const shown = spread ? Math.min(ids.length, RING_MAX) : Math.min(ids.length, STACK)
    ids.forEach((id, i) => {
      const f = s.faces.get(id)!
      place(f, spot.lat, spot.lon)
      const hidden = i >= shown
      setFlag(f, 'hidden', hidden)
      f.hoverAs = spread ? id : ids[0]
      // Hovered, a stack tells who is in it: two names and the rest counted, so the platform's own tooltip stays a
      // line or two rather than a black box over the map. The card has the whole list.
      f.el.title = !spread && i === 0 && ids.length > 1 ? `${ids.slice(0, 2).map((x) => names.get(x)).join(', ')}${ids.length > 2 ? ` +${ids.length - 2}` : ''}` : ''
      if (hidden) { setSide(f, null); lead(f.el, 0, 0); anchor(f, false); return }
      const [dx, dy] = spread ? ringOffset(i, shown) : [fanOffset(i, FAN), -shift]
      offset(f, dx, dy)
      lead(f.el, dx, dy)
      // One dot at the town's own point for the whole group, so the place itself is never empty.
      anchor(f, i === 0 && ids.length > 1)
      setZ(f, id === s.focusId ? 20000 : spread ? 0 : (STACK - i) * 100)
      both([p.x + dx - R, p.y + dy - R, p.x + dx + R, p.y + dy + R])
      // A stack is one stop for the keyboard (its top face opens who is here); a ring, one stop per face.
      if (spread || i === 0) order.push({ id, x: p.x + dx, y: p.y + dy })
      const more = ids.length - shown
      if (!spread && ids.length > 1) {
        s.stackOf.set(id, { lat: spot.lat, lon: spot.lon, ids })
        const places = [...new Set(ids.map((x) => clipPlace(where.get(x) ?? '')))].join(', ')
        setLabel(f, `${places}: ${s.opts.people(ids.length)}, ${ids.slice(0, 3).map((x) => names.get(x)).join(', ')}${ids.length > 3 ? ` +${ids.length - 3}` : ''}`)
      }
      if (spread) {
        // Each face of the ring is named, on its outer side: the top of the ring above, the bottom below.
        setText(f, i === namedFace(shown) && more ? `${names.get(id)} +${more}` : names.get(id)!, s.font)
        const h: Side = dx >= 0 ? 'right' : 'left', o: Side = dx >= 0 ? 'left' : 'right', v: Side = dy < 0 ? 'above' : 'below'
        const prefer: Side[] = Math.abs(dy) > Math.abs(dx) * 2 ? [v, h, o, dy < 0 ? 'below' : 'above'] : [h, v, o, dy < 0 ? 'below' : 'above']
        labels.push({ f, x: p.x + dx, y: p.y + dy, prefer, size: 1 })
      } else if (i === namedFace(shown)) {
        // The name goes beside the whole fan, on the last face drawn: a name put on the first face sat over the
        // second and third, and the room it kept was worked out for the last one, so names crossed each other.
        setText(f, ids.length > 1 ? `${names.get(id)} +${ids.length - 1}` : names.get(id)!, s.font)
        labels.push({ f, x: p.x + dx, y: p.y - shift, prefer: ['right', 'left', 'below', 'above'], size: ids.length })
      } else setSide(f, null)
    })
  }
}

/** Travellers stand apart and above everyone, with their names kept on. */
export function layTravellers(s: LayState, travellers: Traveller[], names: Map<string, string>, taken: Taken, order: TabStop[]) {
  const m = s.map
  const moving: { f: Face; x: number; y: number }[] = []
  for (const { id, pos } of travellers) {
    const f = s.faces.get(id)!
    place(f, pos.lat, pos.lon)
    setFlag(f, 'hidden', false)
    f.el.title = ''
    offset(f, 0, 0)
    lead(f.el, 0, 0)
    anchor(f, false)
    setZ(f, id === s.focusId ? 20000 : 10000)
    setText(f, names.get(id)!, s.font)
    const p = m.latLngToContainerPoint([pos.lat, pos.lon])
    taken.add([p.x - R, p.y - R, p.x + R, p.y + R])
    moving.push({ f, x: p.x, y: p.y })
    order.push({ id, x: p.x, y: p.y })
  }
  return moving
}

/** A traveller is named where there is room. */
export function nameTravellers(moving: Named[], inView: (b: Box) => boolean, free: (b: Box) => boolean, taken: Taken) {
  for (const { f, x, y } of moving) {
    const ways: Side[] = ['right', 'left', 'above', 'below']
    const boxes = sides(f, x, y, ways)
    const i = boxes.findIndex(free)
    // A traveller is named where there is room. Where there is none it is quiet, since at sea a dozen people are a
    // few pixels apart and every name forced to the right of them lay across the next face and the next name. While
    // one or two are on their way, the name is kept even over another mark: there the eye is following them.
    const keep = moving.length <= KEPT_NAMES
    const fit = i >= 0 ? i : keep ? Math.max(0, boxes.findIndex(inView)) : -1
    setSide(f, fit >= 0 ? ways[fit] : null)
    if (fit >= 0) taken.add(boxes[fit])
    f.name.classList.remove('collide')
  }
}

/** The stacks' names, busiest first, each trying four sides. */
export function nameStacks(labels: StackLabel[], free: (b: Box) => boolean, both: (b: Box) => void) {
  for (const { f, x, y, prefer } of labels.sort((a, b) => b.size - a.size)) {
    const boxes = sides(f, x, y, prefer)
    const i = boxes.findIndex(free)
    setSide(f, i >= 0 ? prefer[i] : null)
    if (i >= 0) both(boxes[i])
    // No room for the name on the map: it is still there, under the pointer.
    else if (!f.el.title) f.el.title = f.text
    f.name.classList.remove('collide')
  }
}
