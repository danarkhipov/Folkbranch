// The family on the map, worked out from the archive: the places, the chronicle, the line of descent followed, and the
// tracks, events and bar entries drawn from them. Split from map-view.tsx; React state and memos only, no map.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useQueries, useQuery } from '@tanstack/react-query'
import { api, useApp, useFocusId } from '@/lib/client'
import { personName, type Graph, type Place } from '@/lib/types'
import { useLayers } from '@/lib/map/map-layers'
import { lineFor, lineThread, withLine, type Thread } from '@/lib/map/map-line'
import { schedule } from '@/lib/map/map-pacing'
import { eventYear, lifeSpan, mapTimeline, routePoints, withoutKinds, type RouteStop } from '@/lib/map/map-timeline'
import { chronicleRange, erasOf, type ChronicleList, type ChronicleSwitches, type Entry, type Shape } from '@/lib/chronicle'
import { readLine, writeLine, type Followed } from './map-view-support'
import type { BarEvent, BarFocus } from './map-timeline-bar'
import type { Mark } from './map-people'
import type { LineDraw } from './map-trails'
import { qk } from '@/lib/query-keys'
/** No chronicle yet, the same empty list every render. */
const NO_ENTRIES: Entry[] = []
/** The chronicle's code, loaded only once a switch under Settings > Map shows it. */
export type ChronicleParts = typeof import('./map-chronicle-parts')
/** The family before the places are known: an empty map, not a slow list of everyone missing. */
const NO_ONE: Graph = { persons: [], parentChild: [], unions: [] }

/** `root`: the person the tree's current view is drawn from, if it is narrowed to one; a line may end there. */
export function useMapFamily(root: string | null) {
  const { t, lang, archiveLang, view, graph, family, me, byId } = useApp()
  const focusId = useFocusId()
  const { data: places, isSuccess } = useQuery({ queryKey: qk.places, queryFn: () => api<Place[]>('places') })
  // What was going on around the family, when the owner's switches show it (Settings > Map): `history` draws the
  // shapes, `words` the marks on the bar, the chip, the card and the front page. Off, nothing of it is asked for or
  // loaded. The list comes again on every change; each shape once per version of its entry.
  const layers = useLayers()
  const switches = useQuery({ queryKey: qk.chronicleSwitches, queryFn: () => api<ChronicleSwitches>('chronicle/switches') })
  const history = layers.chronicle && !!switches.data?.history, words = layers.chronicle && !!switches.data?.chronicle
  const chronicle = useQuery({ queryKey: qk.chronicleDisplay(lang, archiveLang), queryFn: () => api<ChronicleList>(`chronicle?${new URLSearchParams({ display: '1', lang, archiveLang })}`), enabled: history || words })
  const entries = (history || words) && chronicle.data?.entries || NO_ENTRIES
  const [parts, setParts] = useState<ChronicleParts | null>(null)
  useEffect(() => {
    if (parts || !(history || words)) return
    let gone = false
    void import('./map-chronicle-parts').then((m) => { if (!gone) setParts(m) }, () => {})
    return () => { gone = true }
  }, [parts, history, words])
  const shapeAnswers = useQueries({ queries: entries.filter((e) => history && e.hasShape).map((e) => ({ queryKey: qk.chronicleShape(e.key, e.updatedAt), queryFn: () => api<{ shape: Shape }>(`chronicle/${encodeURIComponent(e.key)}/shape`).then((r) => [e.key, r.shape] as const), staleTime: Infinity })) })
  const shapesKey = shapeAnswers.map((q) => q.dataUpdatedAt).join()
  const shapes = useMemo(() => new Map(shapeAnswers.flatMap((q) => (q.data ? [q.data] : []))), [shapesKey]) // eslint-disable-line react-hooks/exhaustive-deps
  // Play slows through a moving front only where the front is drawn.
  const eras = useMemo(() => (history ? erasOf(entries) : []), [entries, history])
  // A line is found in the whole family the page holds, not only the part the tree shows, and so is who is placed.
  // Nothing is built before the places come in: without them every life would be worked through only to be missing.
  const whole = useMemo(() => mapTimeline(places ? graph : NO_ONE, places ?? [], t), [graph, places, lang]) // eslint-disable-line react-hooks/exhaustive-deps
  const placedIds = useMemo(() => new Set(whole.tracks.map((x) => x.personId)), [whole])
  /** How each parent and child are linked, for preferring a chain of birth links. */
  const linkKind = useMemo(() => new Map(graph.parentChild.map((l) => [`${l.parentId}|${l.childId}`, l.kind])), [graph])
  /** The line from an ancestor: to the reader's own person, else to the tree's root; null when it is neither's. */
  const lineFrom = useCallback((anc: string | null) => {
    const found = lineFor(family.parents, anc, [me.personId, root], { hidden: (id) => !!byId.get(id)?.hidden, placed: (id) => placedIds.has(id), kind: (p, c) => linkKind.get(`${p}|${c}`) ?? 'birth' })
    return found && { ids: found.ids, you: found.end === me.personId }
  }, [me.personId, root, byId, family, placedIds, linkKind])
  const [lineAnc, setLineAnc] = useState<string | null>(() => (typeof location !== 'undefined' ? readLine() : null))
  const chosenLine = useMemo(() => lineFrom(lineAnc), [lineFrom, lineAnc])
  // The line holds while the person picked is in it: picking someone outside it follows their life instead.
  const line = chosenLine && focusId && chosenLine.ids.includes(focusId) ? chosenLine : null
  const offered = useMemo(() => (line ? line : lineFrom(focusId)), [line, lineFrom, focusId])
  const setLine = (anc: string | null) => setLineAnc(anc)
  // A line that no longer holds (the person picked left it, or its ancestor is gone) is let go while rendering,
  // and the address follows the line chosen.
  if (lineAnc && byId.size && !line) setLineAnc(null)
  useEffect(() => writeLine(lineAnc), [lineAnc])
  // Everyone in the line stands on the map, also those outside the tree's current view.
  const shown = useMemo<Graph>(() => (line ? withLine(view, graph, line.ids) : view), [view, graph, line])
  // By language, not by `t`: the app makes a new `t` every render, and new tracks would rebuild every face.
  const built = useMemo(() => (shown === graph || !places ? whole : mapTimeline(shown, places, t)), [shown, graph, whole, places, lang]) // eslint-disable-line react-hooks/exhaustive-deps
  /** Without the kinds of event the viewer switched off: the same object when none is. */
  const data = useMemo(() => withoutKinds(built, layers.hidden), [built, layers.hidden])
  /** The thread of the line followed, worked out from the tracks drawn. */
  // Null too when nobody in the line is on the map: then there is nothing to draw, play or frame, only the chip to say so.
  const thread = useMemo<Thread | null>(() => {
    if (!line) return null
    const th = lineThread(line.ids.map((id) => {
      const p = byId.get(id), tr = data.tracks.find((x) => x.personId === id) ?? null
      return { id, track: tr, hidden: !!p?.hidden, born: tr?.born ?? (p ? p.birthYear ?? eventYear(p.birthDate) : null) }
    }), Math.min(new Date().getFullYear(), data.max))
    return th.placed ? th : null
  }, [line, data, byId])
  const lineTracks = useMemo(() => (line ? data.tracks.filter((x) => line.ids.includes(x.personId)) : null), [line, data])
  // A line plays at its own pace: its busy years get the time, not the rest of the family's.
  const range = useMemo(() => chronicleRange(data.min, data.max, entries), [data.min, data.max, entries])
  const pacing = useMemo(() => schedule(lineTracks?.length ? lineTracks : data.tracks, range.min, range.max, eras), [data, lineTracks, eras, range])
  // Every event with a place and a year, oldest first: for marks, pulses and the camera.
  // A marriage is a stop for both partners but one mark on the map, as on the bar.
  const events = useMemo<Mark[]>(() => {
    const told = new Set<string>()
    return data.tracks.flatMap((tr) => tr.stops.flatMap((st, i) => {
      if (st.union) { if (told.has(st.union)) return []; told.add(st.union) }
      return [{ key: st.union ? `u:${st.union}` : `${tr.personId}:${i}`, lat: st.lat, lon: st.lon, kind: st.kind, caption: `${st.what} · ${tr.name}`, year: st.year, personId: tr.personId }]
    })).sort((a, b) => a.year - b.year)
  }, [data])
  // The same events as the bar tells them, and whether each brought someone somewhere new (for the histogram).
  // A marriage is a stop for both partners but one event: counted and told once.
  const barEvents = useMemo<BarEvent[]>(() => {
    const told = new Set<string>()
    return data.tracks.flatMap((tr) => tr.stops.flatMap((st, i) => {
      if (st.union) { if (told.has(st.union)) return []; told.add(st.union) }
      const before = tr.stops[i - 1]
      return [{ year: st.year, moved: !!before && (before.lat !== st.lat || before.lon !== st.lon), what: st.what, name: tr.name, place: st.place, personId: tr.personId }]
    })).sort((a, b) => a.year - b.year)
  }, [data])
  /** Every route of everyone in scope, for the still view of the whole family's pattern. */
  const allPoints = useMemo(() => data.tracks.flatMap(routePoints), [data])
  // The person followed, when they have somewhere to stand on the map.
  // Who the map follows. Today one person's life (the app's `p`); the shape leaves room for other ways of following
  // (a line of descent through several people) without changing what reads it.
  // Someone hidden from this reader is followed no more than an id nobody has: no chip, no marks.
  const who = useMemo<Followed | null>(() => (line ? { mode: 'line', ids: line.ids } : focusId && byId.has(focusId) && !byId.get(focusId)!.hidden ? { mode: 'life', ids: [focusId] } : null), [line, focusId, byId])
  const focusTrack = useMemo(() => (who?.mode === 'life' ? data.tracks.find((tr) => tr.personId === who.ids[0]) ?? null : null), [data, who])
  const nameOf = (id: string) => data.tracks.find((x) => x.personId === id)?.name ?? (byId.get(id) ? personName(byId.get(id)!) || t('No name') : '')
  const firstName = (id: string) => (byId.get(id)?.givenName.trim().split(/\s+/)[0] || nameOf(id))
  /** The line's own events, as the bar steps through them: each bearer's during their stretch, and each handover as a birth. */
  const lineSteps = useMemo<BarEvent[] | null>(() => {
    if (!thread) return null
    const out: BarEvent[] = []
    for (const [i, s] of thread.stretches.entries()) {
      const tr = data.tracks.find((x) => x.personId === s.personId)
      const h = thread.handovers.find((x) => x.child === s.personId)
      const last = i === thread.stretches.length - 1
      if (h?.birth) out.push({ year: h.year, moved: false, what: t('Birth'), name: nameOf(s.personId), place: h.bornAt || t('place unknown'), personId: s.personId })
      for (const st of tr?.stops ?? []) {
        if (st.year < s.from || (last ? st.year > s.to : st.year >= s.to)) continue
        if (h?.birth && st.kind === 'birth') continue
        out.push({ year: st.year, moved: false, what: st.what, name: tr!.name, place: st.place, personId: s.personId })
      }
    }
    return out.sort((a, b) => a.year - b.year)
  }, [thread, data]) // eslint-disable-line react-hooks/exhaustive-deps
  const barFocus = useMemo<BarFocus | null>(() => {
    if (thread && line) {
      return { id: line.ids[0], name: nameOf(line.ids[0]), from: thread.start, to: thread.end, steps: lineSteps ?? [], bands: thread.stretches.map((s) => ({ from: s.from, to: s.to, name: firstName(s.personId) })) }
    }
    if (!focusTrack) return null
    const [a, b] = lifeSpan(focusTrack)
    return { id: focusTrack.personId, name: focusTrack.name, from: Math.max(data.min, a), to: Math.min(data.max, b) }
  }, [focusTrack, data, thread, line, lineSteps]) // eslint-disable-line react-hooks/exhaustive-deps
  /** What the trails draw for the line, and the generation marks on the map. */
  const lineDraw = useMemo<LineDraw | null>(() => (thread && line ? { thread, ids: new Set(line.ids), key: line.ids.join(',') } : null), [thread, line])
  const genStops = useMemo(() => {
    if (!thread) return []
    // Marks at one place share one circle: "1·2", and the names beside it in turn.
    const out: (RouteStop & { text: string; who: string[] })[] = []
    for (const h of thread.handovers) {
      if (h.lat === null || h.lon === null) continue
      const same = out.find((r) => r.lat === h.lat && r.lon === h.lon)
      // The year they are first at that place: a birth with no place is not put where they were first placed.
      const who = `${firstName(h.child)} ${Math.floor(h.placeYear)}`
      if (same) { same.visits.push(h.gen); same.years.push(h.placeYear); same.who.push(who); same.text = `${same.who.join(', ')} · ${same.place}` }
      else out.push({ lat: h.lat, lon: h.lon, place: h.place, visits: [h.gen], years: [h.placeYear], who: [who], text: `${who} · ${h.place}` })
    }
    return out
  }, [thread]) // eslint-disable-line react-hooks/exhaustive-deps
  return { allPoints, barEvents, barFocus, chronicle, data, entries, eras, events, focusTrack, genStops, history, isSuccess, layers, line, lineDraw, nameOf, offered, pacing, parts, places, range, setLine, setParts, shapes, shown, switches, thread, who, whole, words }
}
