// The people on the map: a face for each, stacked where several share a town, a name beside each stack, and small
// marks for what happened lately. Faces and words are made once and then only moved or re-labelled: per frame only
// travellers move; stacks and labels are worked out again only when someone appears, leaves, sets off or arrives,
// when the whole year changes, or when the map stops moving.
// The parts: map-people-new-face (one face), -face (changes to it), -stacks (who stands where), -route (the followed
// route's stops), -marks (events).
import type * as Leaflet from 'leaflet'
import { Taken, type Box } from '@/lib/map/map-layout'
import type { Position, RouteStop, Track } from '@/lib/map/map-timeline'
import { place, R, sides, yieldTo, type Face } from './map-people-face'
import { placeMarks, type Mark, type MarkEl } from './map-people-marks'
import { makeFace } from './map-people-new-face'
import { portraitQueue } from './map-people-portraits'
import { labelStops, makeStops, placeStops, type RouteEl } from './map-people-route'
import { FAN, layStacks, layTravellers, nameStacks, nameTravellers, readSpots, type LayState, type StackLabel, type TabStop } from './map-people-stacks'

export { FADE_YEARS, type Mark } from './map-people-marks'

/** From this zoom on, a crowded town spreads its faces in a ring and names each one. */
export const RING_ZOOM = 7

/** A stack of faces pressed (or Enter on it): where it stands and who is in it, for the "who is here" card. */
export interface StackHit { lat: number; lon: number; ids: string[]; el: HTMLElement }

export class PeopleLayer {
  readonly group: Leaflet.LayerGroup
  private faces = new Map<string, Face>()
  private marks = new Map<string, MarkEl>()
  /** Which stack each town was in last time, so a small zoom does not regroup. */
  private stacks = new Map<string, string>()
  /** Everything placed but the travellers, for checking their labels between layouts. */
  private still = new Taken()
  /** What this frame's travellers have taken, emptied and filled again each frame. */
  private placed = new Taken()
  private font = ''
  private capFont = ''
  /** The person followed, and their route's marks. */
  private focusId: string | null = null
  private route: RouteEl[] = []
  /** Following a line of descent: everyone in it, who stay bright while the rest are quieter. */
  private kin: Set<string> | null = null
  /** Faces that stand for a stack of several, by person: pressing one opens who is here. */
  private stackOf = new Map<string, { lat: number; lon: number; ids: string[] }>()
  /** The faces in keyboard order (west to east) and the one that holds the single Tab stop. */
  private order: string[] = []
  private active: string | null = null
  private later: (img: HTMLImageElement, id: string) => void

  private L: typeof Leaflet
  private map: Leaflet.Map
  private opts: { avatar: (id: string) => string; pick: (id: string) => void; stack: (s: StackHit) => void; t: (k: string) => string; /** A stored date as the reader's format writes it. */ date: (v: string) => string; people: (n: number) => string; hover?: (id: string | null) => void }
  constructor(L: typeof Leaflet, map: Leaflet.Map, opts: { avatar: (id: string) => string; pick: (id: string) => void; stack: (s: StackHit) => void; t: (k: string) => string; /** A stored date as the reader's format writes it. */ date: (v: string) => string; people: (n: number) => string; hover?: (id: string | null) => void }) {
    this.L = L; this.map = map; this.opts = opts
    this.group = L.layerGroup().addTo(map)
    const serif = getComputedStyle(document.documentElement).getPropertyValue('--font-serif').trim() || 'serif'
    this.font = `500 11px ${serif}`
    this.capFont = `italic 10.5px ${serif}`
    this.later = portraitQueue(opts.avatar)
  }

  /** A face shown as if hovered (a relative's line hovered elsewhere on the page), or none. */
  private lit: string | null = null
  highlight(id: string | null) {
    if (this.lit === id) return
    const was = this.lit && this.faces.get(this.lit)
    if (was && !was.el.matches(':hover') && document.activeElement !== was.el) { was.el.classList.remove('open'); was.marker.setZIndexOffset(was.z) }
    this.lit = id
    const f = id && this.faces.get(id)
    if (f) { f.el.classList.add('open'); f.marker.setZIndexOffset(30000) }
  }

  /**
   * Follows one person: their face is ringed and on top, their route's stops are numbered, everyone else is quieter.
   * A line of descent gives its generation marks as the stops (with their own words) and everyone in it as `kin`.
   */
  setFocus(id: string | null, stops: (RouteStop & { text?: string })[], kin: Set<string> | null = null) {
    this.focusId = id
    this.kin = kin
    for (const r of this.route) this.group.removeLayer(r.marker)
    this.route = []
    if (!id) return
    this.route = makeStops(this.L, this.group, stops, !!kin, this.font)
  }

  /** Along a line, who carries it now: their face wears the rings. Only names it; the next layout shows it. */
  setCurrent(id: string | null) { if (this.kin) this.focusId = id }
  /** The relatives a story names (story focus): everyone else goes quiet at the next layout. Null: nobody apart. */
  private concerned: Set<string> | null = null
  setConcerned(ids: Set<string> | null) { this.concerned = ids }

  /** A face pressed or Entered: a stack opens who is here, a single face follows that person. */
  private activate(id: string) {
    const st = this.stackOf.get(id), f = this.faces.get(id)
    if (st && st.ids.length > 1 && f) this.opts.stack({ ...st, el: f.el })
    else this.opts.pick(id)
  }
  /** The arrow keys walk the faces west to east; the face reached becomes the Tab stop. */
  private roam(id: string, d: number) {
    if (!this.order.length) return
    const i = this.order.indexOf(id)
    const to = this.order[(Math.max(0, i) + d + this.order.length) % this.order.length]
    this.setActive(to)
    this.faces.get(to)?.el.focus({ preventScroll: true })
  }
  private setActive(id: string | null) {
    if (this.active === id) return
    if (this.active) this.faces.get(this.active)?.el.setAttribute('tabindex', '-1')
    this.active = id
    if (id) this.faces.get(id)?.el.setAttribute('tabindex', '0')
  }
  /**
   * The family changed (someone's edit came in): faces of people no longer shown go, everyone else keeps their face,
   * their stack and the keyboard's place, so a live edit does not shake the map. Event marks are made again.
   */
  reset(keep: ReadonlySet<string>) {
    for (const [id, f] of this.faces) if (!keep.has(id)) { this.group.removeLayer(f.marker); this.faces.delete(id) }
    for (const mk of this.marks.values()) this.group.removeLayer(mk.marker)
    this.marks.clear()
    this.stackOf.clear()
    if (this.active && !keep.has(this.active)) this.active = null
  }

  private face(id: string, name: string): Face {
    let f = this.faces.get(id)
    if (f) return f
    f = makeFace(this.L, id, name, this.font, { later: this.later, activate: (x) => this.activate(x), setActive: (x) => this.setActive(x), roam: (x, d) => this.roam(x, d), hover: this.opts.hover })
    this.faces.set(id, f)
    return f
  }

  /** Per frame: travellers move, with their labels. True when the picture changed enough to lay it out again. */
  frame(positions: Map<string, Position | null>): boolean {
    let changed = false
    // What travellers' names give way to this frame: everything still, and the travellers already placed.
    const placed = this.placed
    placed.clear()
    const now = { hit: (b: Box) => this.still.hit(b) || placed.hit(b), add: placed.add }
    // Only those with somewhere to stand are placed at all, so the one frame walks them rather than every life in
    // the family. A face still shown for someone gone is caught by the count and laid out away at once.
    let live = 0
    for (const [id, pos] of positions) {
      if (!pos) continue
      live++
      const f = this.faces.get(id)
      if (!f?.shown) { changed = true; continue }
      if (!!pos.leg !== f.moving) { changed = true; continue }
      if (!f.moving) continue
      // On the way they are on their own, not in a town's stack.
      f.hoverAs = undefined
      place(f, pos.lat, pos.lon)
      const p = this.map.latLngToContainerPoint([pos.lat, pos.lon])
      // Just setting off or about to arrive, they stand over a town's stack: a press there is meant for the stack.
      const { pts } = pos.leg!.path
      const over = (ll: [number, number]) => { const q = this.map.latLngToContainerPoint(ll); return Math.abs(q.x - p.x) < 2 * R + 2 * FAN && Math.abs(q.y - p.y) < 2 * R }
      yieldTo(f, over(pts[0]) || over(pts[pts.length - 1]))
      // Their label gives way to anything already placed, until the next layout.
      if (f.side) {
        const [box] = sides(f, p.x, p.y, [f.side])
        const hit = now.hit(box)
        if (hit !== f.name.classList.contains('collide')) f.name.classList.toggle('collide', hit)
        now.add([p.x - R, p.y - R, p.x + R, p.y + R])
        if (!hit) now.add(box)
      }
    }
    let shown = 0
    for (const f of this.faces.values()) if (f.shown) shown++
    return changed || live !== shown
  }

  /**
   * Lays everything out again: faces first (so no label covers a face), then travellers' names, then stacks' names
   * (busiest first, each trying four sides), then event marks. Returns what is taken, for the atlas's names.
   */
  layout(tracks: Track[], positions: Map<string, Position | null>, marks: Mark[], year: number, blocked: Box[] = [], captions = false): Taken {
    const m = this.map, taken = new Taken(), still = new Taken()
    const both = (b: Box) => { taken.add(b); still.add(b) }
    // The app's own bars over the map: names and marks keep clear of them.
    blocked.forEach(both)
    const ring = m.getZoom() >= RING_ZOOM
    // The spot the followed person rests on: a town's stack there moves aside, so the followed face does not hide it.
    const focusPos = this.focusId ? positions.get(this.focusId) : null
    const focusSpot = focusPos && !focusPos.leg ? `${focusPos.lat},${focusPos.lon}` : null
    const names = new Map(tracks.map((tr) => [tr.personId, tr.name]))
    const state: LayState = { map: m, faces: this.faces, font: this.font, focusId: this.focusId, kin: this.kin, concerned: this.concerned, stacks: this.stacks, stackOf: this.stackOf, opts: this.opts }
    const show = (id: string, name: string) => {
      const face = this.face(id, name)
      if (!face.shown) { this.group.addLayer(face.marker); face.shown = true }
      return face
    }
    const hide = (f: Face) => { this.group.removeLayer(f.marker); f.shown = false; f.yields = false }
    const { spots, travellers } = readSpots(state, tracks, positions, show, hide)
    const order: TabStop[] = []
    const where = new Map(tracks.map((tr) => [tr.personId, positions.get(tr.personId)?.at.place ?? '']))
    const labels: StackLabel[] = []
    layStacks(state, { spots, ring, focusSpot, names, where, both, order, labels })
    this.stacks = state.stacks
    const moving = layTravellers(state, travellers, names, taken, order)
    // One Tab stop for all the faces; the arrows go west to east.
    this.order = order.sort((a, b) => a.x - b.x || a.y - b.y).map((o) => o.id)
    for (const [id, f] of this.faces) if (id !== this.active && f.el.tabIndex !== -1) f.el.tabIndex = -1
    this.setActive(this.active && this.order.includes(this.active) ? this.active : this.order[0] ?? null)
    const routeBoxes = placeStops(this.route, m, taken, both, year, this.font)
    // A name must stay on the screen: one that would run off an edge goes to another side.
    const size = m.getSize()
    const inView = (b: Box) => b[0] >= 2 && b[2] <= size.x - 2 && b[1] >= 0 && b[3] <= size.y
    const free = (b: Box) => inView(b) && !taken.hit(b)
    nameTravellers(moving, inView, free, taken)
    labelStops(routeBoxes, free, both)
    nameStacks(labels, free, both)
    placeMarks({ L: this.L, map: m, group: this.group, marks: this.marks, capFont: this.capFont, focusId: this.focusId, kin: this.kin, concerned: this.concerned, pick: this.opts.pick }, marks, year, taken, still, captions)
    this.still = still
    return taken
  }

  /** How many event marks are drawn now. */
  get markCount() { return this.marks.size }
}

