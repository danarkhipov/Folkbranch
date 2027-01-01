// The photos on the chart, sharper or coarser by how large they are drawn. One keeper for the whole chart, outside React, so
// that zooming never draws a card again for its picture's sake.
//
// The rule it holds to: a face once shown never goes away. A better copy is fetched and decoded beside it and only then takes
// its place, in one frame; a copy that does not come leaves the one that is there; zooming out keeps the larger one. The quiet
// silhouette (components/portrait.tsx) is for a face of which nothing has come yet.
//
// What is asked for: the faces in the window, those with nothing to show first, then the nearest to its middle. A first copy
// may come while the chart moves; a better one waits until it has stood still. When nothing else is wanted, the people on the
// page around the window get a small first copy, one at a time.
import { AVATAR_SIZES, betterSize, type AvatarSize } from './avatar-sizes'
import { RETRY_AFTER_MS } from './image-retry'
import { isOpened, sinceTouched, stillHeld, STILL_MS } from './hands-off'

/** A portrait on the chart is this wide, in the chart's own px (.pcard .ava). */
const FACE = 60
/** Under this zoom a face is three px wide: its colour says as much, and nothing is fetched for it. */
export const DOT_ZOOM = 0.05
/** Seen from afar a portrait grows into the room its words left, keeping about 15 px on the screen for as long as it fits; stepped. */
export const faceScale = (k: number) => Math.round(Math.min(1.6, Math.max(1, 0.25 / k)) * 10) / 10
/** From this zoom on a face coming in while the chart stands fades in; smaller, nobody would see it. */
const FADE_ZOOM = 0.25
/** A browser opens six connections to one server; more would only queue there, where they cannot be put in order. */
const AT_ONCE = 6
/** The faces out of the window come last, one after another, in this size: when the zoom comes to them, they are there. */
const SPARE_SIZE: AvatarSize = 32
/** And this many of them at once: one after another, a family of three hundred took minutes on a slow line. */
const SPARE_AT_ONCE = 3
/** How many are put on the page in one frame, while the chart moves and when it stands, and in how many ms of it at most: they
 *  are decoded before (img.decode, off the page's thread), so putting them is cheap, but not free. */
const PUT_MOVING = 2, PUT_STILL = 6, PUT_OPENING = 24, PUT_MS = 3
/** Faces asked for in one answer (GET avatars, lib/api/routes/family.ts), when the keeper is given a way to: in the window, and
 *  of those out of it. On a slow line six at a time waited a round trip each. */
const PACK_MOST = 100
/** Those out of the window come in smaller answers: one of a hundred took 50 ms of the page's thread to unpack on a slow phone. */
const SPARE_PACK = 30
/** And this many of an answer's pictures are made in one task. */
const MAKE_AT_ONCE = 12
/** A little beyond the window, so a face is on its way before it is wholly in. On-screen px. */
const EDGE = 60
/** What the decoded copies may take together before the sharp ones far away are let go. */
export const FACE_BYTES = 64 * 1024 * 1024

export interface FaceView { x: number; y: number; k: number; w: number; h: number; dpr: number }

interface Face {
  id: string
  /** The photo's address without a size: another address is another photo. */
  url: string
  /** Where its middle is on the chart. */
  x: number
  y: number
  host: HTMLElement | null
  copies: Map<AvatarSize, HTMLImageElement>
  shown: HTMLImageElement | null
  /** The photo has no more detail than this: a larger copy would be the same. */
  most: number
  asking: boolean
  fails: number
  after: number
  gone: boolean
  /** Left out of an answer of many: asked for alone from now on, where a refusal is told (404) and a failure waits before again. */
  alone?: boolean
}

export const onScreen = (v: FaceView, x: number, y: number, edge = EDGE) => {
  const sx = v.x + x * v.k, sy = v.y + y * v.k, r = (FACE / 2) * faceScale(v.k) * v.k + edge
  return sx > -r && sy > -r && sx < v.w + r && sy < v.h + r
}
const away = (v: FaceView, f: { x: number; y: number }) => Math.hypot(v.x + f.x * v.k - v.w / 2, v.y + f.y * v.k - v.h / 2)
const best = (f: Pick<Face, 'copies'>) => (f.copies.size ? Math.max(...f.copies.keys()) : undefined)
const weight = (img: HTMLImageElement) => img.naturalWidth * img.naturalHeight * 4

function portrait(faces: Map<string, Face>, { id, url, x, y }: Pick<Face, 'id' | 'url' | 'x' | 'y'>) {
  let f = faces.get(id)
  if (!f) {
    f = { id, url, x, y, host: null, copies: new Map(), shown: null, most: AVATAR_SIZES.at(-1)!, asking: false, fails: 0, after: 0, gone: false }
    faces.set(id, f)
  }
  return f
}

/** The size this face should be asked for now, or null. */
export function wanted(f: Pick<Face, 'copies' | 'most' | 'asking' | 'gone' | 'after'>, v: FaceView, moving: boolean, now: number): AvatarSize | null {
  if (f.asking || f.gone || f.after > now || v.k < DOT_ZOOM) return null
  const have = best(f)
  if (have !== undefined && (moving || have >= f.most)) return null
  return betterSize(Math.min(FACE * faceScale(v.k) * v.k * v.dpr, f.most), have)
}

export interface FaceKeeper {
  /** People whose cards are not on the page yet, but whose faces may come ahead, smallest first, as the spare ones do: when their
   *  cards come, the face is there. */
  expect: (faces: { id: string; url: string; x: number; y: number }[], opening?: boolean) => void
  pending: () => number
  /** A card's portrait is on the page: what is already here is shown at once, the rest comes. Returns how to let it go. */
  hold: (host: HTMLElement, face: { id: string; url: string; x: number; y: number }) => () => void
  look: (view: FaceView, moving: boolean) => void
  /** The photo is no longer this person's to show (taken off, or hidden from this viewer). */
  forget: (id: string) => void
  /** The line is back, or the person is: what did not come is asked for again. */
  again: () => void
  bytes: () => number
}

/** Drop detached copies first. Mounted portraits keep at least their smallest copy. */
function trimFaces(faces: Map<string, Face>, held: Set<Face>, opening: Set<Face>, v: FaceView, over: number, show: (f: Face, img: HTMLImageElement) => void) {
  if (over <= 0) return
  for (const f of faces.values()) {
    if (f.host || f.asking || held.has(f) || opening.has(f)) continue
    for (const img of f.copies.values()) over -= weight(img)
    faces.delete(f.id)
    if (over <= 0) return
  }
  const far = [...faces.values()].filter((f) => f.copies.size > 1 && !(f.host && onScreen(v, f.x, f.y))).sort((a, b) => away(v, b) - away(v, a))
  for (const f of far) {
    const least = Math.min(...f.copies.keys()) as AvatarSize
    for (const [size, img] of f.copies) if (size !== least) { over -= weight(img); f.copies.delete(size) }
    show(f, f.copies.get(least)!)
    if (over <= 0) return
  }
}

interface Tools { /** Many faces of one size in one answer: person id → an address to show it from; null when that fails. */ pack?: (faces: { id: string; url: string }[], size: AvatarSize) => Promise<Map<string, string> | null>; /** Whether nothing may be put on the page now but what is in sight (the chart growing out of the loader). */ paused?: () => boolean; image: () => HTMLImageElement; frame: (fn: () => void) => void; status: (url: string) => Promise<number>; limit?: number; /** Whether the line may be used for faces nobody sees yet. */ spare?: () => boolean; /** How much longer, in ms, the page must be left alone before those faces are asked for and put on it. */ lull?: () => number; /** Runs `fn` in a task of its own, soon. */ defer?: (fn: () => void) => void }

export function faceKeeper({ image, frame, status, limit = FACE_BYTES, spare = () => false, lull = () => 0, paused = () => false, pack, defer: task = (fn) => { setTimeout(fn, 0) } }: Tools): FaceKeeper {
  const faces = new Map<string, Face>()
  const held = new Set<Face>()
  const opening = new Set<Face>()
  const ready: { f: Face; size: AvatarSize; img: HTMLImageElement; url: string; spare: boolean }[] = []
  let view: FaceView | null = null
  let moving = false
  let loading = 0
  let soon = false
  let putting = false
  let trimPending = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let later: ReturnType<typeof setTimeout> | undefined

  const show = (f: Face, img: HTMLImageElement) => {
    const old = f.shown
    f.shown = img
    if (!f.host) return
    // Put there as already shown, it does not fade in: a hundred small faces fading at once were a hundred layers in Safari.
    const { host } = f, fade = host.dataset.here === undefined && !moving && !!view && view.k >= FADE_ZOOM && onScreen(view, f.x, f.y, 0)
    if (!fade) host.dataset.here = ''
    if (img.parentNode !== f.host) f.host.append(img)
    if (old && old !== img) {
      // The one under it stays for the frame in which the new one is first drawn.
      frame(() => frame(() => { if (f.shown !== old && old.parentNode === host) old.remove() }))
    }
    // The first copy fades in over the silhouette, from the frame after it is put there.
    if (fade) frame(() => { host.dataset.here = '' })
  }

  const put = () => {
    putting = false
    // A face nobody was waiting for is put on the page only when the chart stands and the page is left alone.
    const free = !moving && lull() <= 0 && !paused()
    // A spare one whose card has come into the window meanwhile is waited for now, like the rest there.
    const seen = (r: (typeof ready)[number]) => !!r.f.host && !!view && onScreen(view, r.f.x, r.f.y)
    // One with no card on the page is only kept (nothing is drawn): it is never held back, so a card that comes has its face.
    const now = (r: (typeof ready)[number]) => !r.f.host || ((free || !r.spare || seen(r)) && (!moving || !r.f.copies.size))
    const from = performance.now()
    // Under the cover all mounted portraits can arrive together. Keep the same time budget per frame.
    for (let n = moving ? PUT_MOVING : opening.size && !isOpened() ? PUT_OPENING : PUT_STILL; n > 0 && ready.length && performance.now() - from < PUT_MS;) {
      const i = ready.findIndex(now)
      if (i < 0) break
      const [{ f, size, img, url }] = ready.splice(i, 1)
      f.asking = false
      if (f.url !== url || faces.get(f.id) !== f) continue
      f.copies.set(size, img)
      trimPending = true
      if (img.naturalWidth < size) f.most = size
      f.fails = 0
      show(f, img)
      if (f.host) n--
    }
    if (!ready.length) pump()
    else if (ready.some(now)) putSoon()
    else if (!moving) { clearTimeout(later); later = setTimeout(putSoon, Math.max(200, lull())) }
  }
  const putSoon = () => { if (!putting) { putting = true; frame(put) } }

  const ask = (f: Face, size: AvatarSize, far = false) => {
    const { url } = f
    const src = `${url}${url.includes('?') ? '&' : '?'}s=${size}`
    const img = image()
    f.asking = true
    loading++
    img.alt = ''
    img.draggable = false
    img.className = 'portrait-photo'
    // It is decoded before it is put on the page; drawn together with the rest of the frame, it never leaves a hole.
    img.decoding = 'sync'
    const done = (ok: boolean) => {
      loading--
      if (ok) { ready.push({ f, size, img, url, spare: far }); putSoon() }
      pumpSoon()
    }
    img.onload = () => { void img.decode().catch(() => {}).then(() => done(true)) }
    img.onerror = () => {
      void status(src).then((code) => {
        f.asking = false
        if (f.url === url) {
          if (code === 404 || code === 410) f.gone = true
          else { f.after = Date.now() + (RETRY_AFTER_MS[f.fails] ?? Infinity); f.fails++ }
        }
        done(false)
      })
    }
    img.src = src
  }

  let packs = !!pack
  /** Several in one answer; what does not come in it is asked for alone the next time round, and a failed answer ends packing. */
  const askMany = (group: Face[], size: AvatarSize, far: boolean) => {
    loading++
    for (const f of group) f.asking = true
    // The address each was asked for: a photo changed meanwhile is not the one that comes.
    const asked = new Map(group.map((f) => [f, f.url]))
    void pack!(group.map(({ id, url }) => ({ id, url })), size).catch(() => null).then((got) => {
      loading--
      if (!got) packs = false
      // A few at a time, a task each: a hundred pictures made in one go held the page for a frame of 85 ms on a slow phone, just
      // after it had opened, as the first touch could come.
      const one = (f: Face) => {
        const src = got?.get(f.id), url = asked.get(f)!
        if (!src || f.url !== url) {
          f.asking = false
          if (src) URL.revokeObjectURL(src)
          // Not in an answer that came: never in one again (else it was asked for in every pack, at once, for ever).
          else if (got) f.alone = true
          return
        }
        const img = image()
        img.alt = ''
        img.draggable = false
        img.className = 'portrait-photo'
        img.decoding = 'sync'
        img.onload = () => { void img.decode().catch(() => {}).then(() => { URL.revokeObjectURL(src); ready.push({ f, size, img, url, spare: far }); putSoon() }) }
        img.onerror = () => { URL.revokeObjectURL(src); f.asking = false; pumpSoon() }
        img.src = src
      }
      const slice = (from: number) => {
        for (const f of group.slice(from, from + MAKE_AT_ONCE)) one(f)
        if (from + MAKE_AT_ONCE < group.length) task(() => slice(from + MAKE_AT_ONCE))
        else pumpSoon()
      }
      slice(0)
    })
  }

  const pump = () => {
    soon = false
    clearTimeout(timer)
    if (!view) return
    // A whole branch can unmount after the last download. Sweep once after the gesture, even on a cache hit.
    if (trimPending && !ready.length && (!moving || !held.size)) {
      trimPending = false
      trimFaces(faces, held, opening, view, bytes() - limit, show)
    }
    const v = view, now = Date.now(), list: { f: Face; size: AvatarSize; rank: number }[] = []
    let next = Infinity
    for (const f of held) {
      // The opening already knows where later batches of cards will stand. Include their visible faces in
      // the first pack instead of competing for a connection on every frame that mounts another batch.
      if ((!f.host && (!packs || isOpened())) || !onScreen(v, f.x, f.y)) continue
      if (f.after > now) next = Math.min(next, f.after)
      const size = wanted(f, v, moving, now)
      if (size) list.push({ f, size, rank: (f.copies.size ? 1e7 : 0) + away(v, f) })
    }
    list.sort((a, b) => a.rank - b.rank)
    // Those with nothing to show yet, in one answer for each size wanted; the rest (a sharper copy, a few) one by one.
    if (packs) for (const size of new Set(list.filter(({ f }) => !f.copies.size).map((x) => x.size))) {
      const group = list.filter((x) => x.size === size && !x.f.copies.size && !x.f.asking && !x.f.alone).slice(0, PACK_MOST).map((x) => x.f)
      if (group.length >= 3 && loading < AT_ONCE) void askMany(group, size, false)
    }
    for (const { f, size } of list) { if (loading >= AT_ONCE) break; if (!f.asking) ask(f, size) }
    // Fetch the remaining opening portraits under the cover. Keep the on-screen pack first.
    if (opening.size && !isOpened()) {
      const batch: Face[] = []
      for (const f of opening) {
        if (f.copies.size || f.gone || f.fails || f.asking) continue
        if (loading >= AT_ONCE) break
        if (!packs || f.alone) ask(f, SPARE_SIZE)
        else batch.push(f)
        if (batch.length === PACK_MOST) void askMany(batch.splice(0), SPARE_SIZE, false)
      }
      if (batch.length && loading < AT_ONCE) void askMany(batch, SPARE_SIZE, false)
    }
    if (paused()) next = Math.min(next, now + 300)
    else if (v.k >= DOT_ZOOM && !moving && loading < SPARE_AT_ONCE && !ready.length && !list.length && spare()) {
      const first = [...held].filter((f) => !f.copies.size && !f.asking && !f.gone && f.after <= now && !(packs && f.alone)).sort((a, b) => away(v, a) - away(v, b)).slice(0, packs ? SPARE_PACK : SPARE_AT_ONCE - loading)
      const wait = first.length ? lull() : 0
      if (first.length && wait > 0) next = Math.min(next, now + wait)
      else if (packs && first.length >= 3) void askMany(first, SPARE_SIZE, true)
      else for (const f of first.slice(0, SPARE_AT_ONCE - loading)) ask(f, SPARE_SIZE, true)
    }
    if (next < Infinity) timer = setTimeout(pump, next - now + 20)
  }
  const pumpSoon = () => { if (!soon) { soon = true; frame(pump) } }

  const bytes = () => { let n = 0; for (const f of faces.values()) for (const img of f.copies.values()) n += weight(img); return n }

  return {
    pending() {
      let n = 0
      for (const f of opening) if (!f.copies.size && !f.gone && !f.fails) n++
      return n
    },
    expect(list, preload = false) {
      for (const f of held) if (!f.host) held.delete(f)
      trimPending = true
      opening.clear()
      for (const item of list) {
        const f = portrait(faces, item)
        if (preload) opening.add(f)
        held.add(f)
      }
      pumpSoon()
    },
    hold(host, item) {
      const face = portrait(faces, item), { url, x, y } = item
      // A new photo of the same person: the old one stands until the new one is here.
      if (face.url !== url) Object.assign(face, { url, copies: new Map(), most: AVATAR_SIZES.at(-1)!, fails: 0, after: 0, gone: false, alone: false })
      Object.assign(face, { host, x, y })
      held.add(face)
      if (face.shown) { host.append(face.shown); host.dataset.here = '' }
      pumpSoon()
      return () => {
        if (face.host !== host) return
        // A cached image must not keep a detached card and its React tree alive.
        if (face.shown?.parentNode === host) face.shown.remove()
        face.host = null
        held.delete(face)
        trimPending = true
        pumpSoon()
      }
    },
    look(next, busy) {
      view = next
      moving = busy
      if (ready.length) putSoon()
      pumpSoon()
    },
    forget(id) {
      const f = faces.get(id)
      if (!f) return
      f.shown?.remove()
      held.delete(f)
      opening.delete(f)
      faces.delete(id)
    },
    again() {
      for (const f of faces.values()) { f.fails = 0; f.after = 0 }
      pumpSoon()
    },
    bytes,
  }
}

let chart: FaceKeeper | undefined
/** The chart's keeper: it outlives the chart, so coming back from the map the faces are there at once. */
export function chartFaces(): FaceKeeper {
  if (chart) return chart
  const keeper = faceKeeper({
    image: () => new Image(),
    frame: (fn) => { requestAnimationFrame(fn) },
    status: (url) => fetch(url).then((r) => r.status, () => 0),
    lull: () => Math.max(0, STILL_MS - sinceTouched()),
    paused: stillHeld,
    // Only the server's own portraits come in packs (the demo's are in this browser already).
    pack: async (list, size) => {
      const mine = list.filter((x) => x.url.startsWith('/api/v1/persons/'))
      if (mine.length < list.length) return null
      const res = await fetch(`/api/v1/avatars?s=${size}&ids=${mine.map((x) => encodeURIComponent(x.id)).join(',')}`, { headers: { accept: 'image/webp,image/*' } })
      if (!res.ok) return null
      const type = res.headers.get('x-avatar-format') === 'jpeg' ? 'image/jpeg' : 'image/webp'
      const buf = await res.arrayBuffer(), n = new DataView(buf).getUint32(0)
      const index = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as [string, number][]
      const out = new Map<string, string>()
      let at = 4 + n
      for (const [id, len] of index) { out.set(id, URL.createObjectURL(new Blob([new Uint8Array(buf, at, len)], { type }))); at += len }
      return out
    },
    // Background work after the cover leaves respects data saver.
    spare: () => { if (!isOpened()) return false; const line = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection; return !line?.saveData && !line?.effectiveType?.endsWith('2g') },
  })
  addEventListener('online', keeper.again)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) keeper.again() })
  return (chart = keeper)
}
