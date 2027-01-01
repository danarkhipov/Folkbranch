'use client'
// The family on a map through time. One story clock (map-clock) moves everyone along their journeys; the atlas
// (map-atlas), the trails (map-trails) and the faces (map-people) are drawn from it; the camera (map-follow) holds
// still unless someone would leave the view; the bar (map-timeline-bar) plays and scrubs the clock.
// The hooks below run in this order on purpose: their effects do.
import { may } from '@/lib/access/policy'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { LocateFixed, Newspaper } from 'lucide-react'
import { avatarUrl, useApp, useFocusId } from '@/lib/client'
import { aheadPoints } from '@/lib/map/map-camera'
import { threadPoints } from '@/lib/map/map-line'
import { routePoints } from '@/lib/map/map-timeline'
import { entryMoment } from '@/lib/chronicle'
import { warmAtlas } from './map-atlas'
import { useStoryClock } from './map-clock'
import { narrow, readYear, type Engine, type MapState } from './map-view-support'
import { useMapFamily } from './use-map-family'
import { useRelayout } from './map-relayout'
import { AddEventButton } from './map-add-event'
import { useMapChip } from './use-map-chip'
import { useChronicleLayer } from './use-map-chronicle-layer'
import { usePlacer } from './map-positions'
import { useMapRoom } from './use-map-room'
import { useLatest } from './use-latest'
import { useLeafletMap } from './use-leaflet-map'
import { useMapPlayback } from './use-map-playback'
import { useFamilyOnMap } from './use-map-family-on-map'
import { useFollowedRoute } from './use-map-followed-route'
import { usePlaceCard } from './use-map-place-card'
import { useChronicleFront } from './use-map-front'

import { MapGaps } from './map-gaps'
import { FADE_YEARS } from './map-people'
import { MapPlaceCard } from './map-place-card'
import { TimelineBar, type BarEra, type Show } from './map-timeline-bar'
import { MapLegend } from './map-layers'
import { Button } from '@/components/ui/button'
const NO_ERAS: BarEra[] = []

/**
 * `card`: whether the person card is open. Who is followed is the app's `focusId` (`p`); the two are apart here.
 * `root`: the person the tree's current view is drawn from, if it is narrowed to one; a line may end there.
 */
export default function MapView({ onShown, card: cardOpen, onCard, sideOpen = false, root = null }: { onShown: () => void; card: boolean; onCard: (open: boolean) => void; sideOpen?: boolean; root?: string | null }) {
  const app = useApp()
  const { t, lang, dates, me, focus, byId, assistantShown } = app
  const focusId = useFocusId()
  const { allPoints, barEvents, barFocus, chronicle, data, entries, events, focusTrack, genStops, history, isSuccess, layers, line, lineDraw, nameOf, offered, pacing, parts, range, setLine, setParts, shapes, switches, thread, who, words } = useMapFamily(root)
  const clock = useStoryClock(pacing, data.min)
  // Play along a line runs the relay: from its start when the moment is outside it, and it stops at its end.
  const play = () => {
    if (thread && !clock.playing && (clock.at.current < thread.start || clock.at.current >= thread.end)) clock.seek(thread.start)
    clock.toggle()
  }
  const pause = useLatest(clock.toggle)
  // Faces, marks or both, from the layers.
  const show: Show = layers.people && layers.events ? 'both' : layers.people ? 'people' : 'events'
  const [counts, setCounts] = useState({ people: 0, events: 0 })
  const [following, setFollowing] = useState(true)
  const [ready, setReady] = useState(false)
  // Read once, before anything writes the address.
  const [urlYear] = useState(() => (typeof location !== 'undefined' ? readYear() : null))
  const box = useRef<HTMLDivElement>(null)
  const engine = useRef<Engine | null>(null)
  /**
   * Someone picked on the map is followed; on a phone the sheet stays closed until "Open" in the bar. Along a line,
   * someone in it keeps the line and the moment moves into their stretch; anyone else is followed for their own life.
   */
  const follow = (id: string) => {
    const s = thread?.stretches.find((x) => x.personId === id)
    focus(id, { center: false })
    if (narrow()) onCard(false)
    if (!s) return
    const y = clock.at.current
    if (y < s.from || y >= s.to) { clock.seek(s.from, true) }
  }
  const pick = useLatest(follow)
  const cardOpenRef = useLatest(cardOpen)
  const faceOf = useLatest((id: string) => (byId.get(id) ? avatarUrl(byId.get(id)!) : ''))
  /** What the canvas and the layout read, kept outside React. */
  const state = useRef<MapState>({ tracks: [], year: data.min, positions: new Map(), pulses: [], ink: '#2a2620', show: 'both', events: [], focus: null, line: null, points: [] })
  const departedRef = useRef(layers.departed)
  useLayoutEffect(() => { state.current.focus = focusTrack; state.current.line = lineDraw; state.current.routes = layers.routes; state.current.trails = layers.trails; state.current.departed = layers.departed; departedRef.current = layers.departed })
  const chronicleLayer = useChronicleLayer({ engineRef: engine, ready, parts, history, entries, shapes, lang, minYear: data.min })
  const { chronRef, chronicleShownRef, lookRef } = chronicleLayer
  // Chosen in the map's layers: the lines are drawn again at once.
  useEffect(() => { engine.current?.ghost.redraw(); engine.current?.live.redraw() }, [layers.routes, layers.trails])
  /** The places a followed route or line keeps in view, framed once when it is followed; null when no one is. */
  const followPoints = useMemo(() => (thread ? threadPoints(thread) : focusTrack ? routePoints(focusTrack) : null), [thread, focusTrack])
  const followRef = useLatest(followPoints)
  /** Where a line's play stops: its end (the present, or the end of the last life). */
  const lineEndRef = useLatest(thread?.end ?? null)
  const tr = useLatest(t)
  const langRef = useLatest(lang)
  const datesRef = useLatest(dates)
  /** Faces, names and marks laid out again; set below, once the layout can read the moment. */
  const relayout = useRef(() => {})
  const { card, close: closePlace, closeCard, zoomCard, openStack } = usePlaceCard(engine, state, byId)
  useLeafletMap({ box, engine, state, handlers: { faceOf, pick, openStack, tr, datesRef, langRef, chronRef }, relayout, onShown, onUserLeft: () => setFollowing(false), onMove: closePlace, setReady })

  const relayoutNow = useRelayout(engine, state, setCounts)
  useLayoutEffect(() => { relayout.current = relayoutNow })

  const placer = usePlacer(state, departedRef)
  const place = placer.place
  // The dead kept or let go: everyone is placed again, and the faces and lines follow.
  useEffect(() => {
    const st = state.current
    placer.reset(); st.positions.clear(); st.positions = place(st.year)
    relayout.current(); engine.current?.ghost.redraw(); engine.current?.live.redraw()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layers.departed])
  /** The places the camera should keep in view from a moment on: people now and soon, or events in events mode. */
  const keepInView = (y: number, ahead: number): [number, number][] => {
    const st = state.current
    // Following one person or a line, the camera keeps their whole route: it was framed when they were picked.
    if (followRef.current && st.show !== 'events') return followRef.current
    if (st.show === 'events') return st.events.filter((ev) => ev.year <= y + ahead && y - ev.year < FADE_YEARS).map((ev) => [ev.lat, ev.lon])
    return aheadPoints(st.tracks, y, y + ahead)
  }

  useMapPlayback({ ready, clock, pacing, engine, state, chronicle: chronicleLayer, place, relayout, keepInView, followRef, followPoints, allPoints, lineEndRef, pause })
  const started = useFamilyOnMap({ box, engine, state, ready, data, events, show, isSuccess, urlYear, clock, placer, keepInView, relayout, onShown, onPeopleChanged: closePlace })
  const followKey = useFollowedRoute({ engine, state, ready, started, focusTrack, thread, lineDraw, genStops, followPoints, keepInView, clock, urlYear, data, isSuccess, cardOpen, cardOpenRef, relayout, onNewRoute: closePlace, onFollowing: () => setFollowing(true) })
  const { chip, gapsOpen, setGapsOpen, lineGapIds } = useMapChip({ who, thread, line, offered, setLine, focusTrack, data, nameOf, cardOpen, onCard, clock, isSuccess })
  const bar = useMapRoom(box, { assistantShown, focusId, cardOpen })
  const front = useChronicleFront({ app, entries, shapes, sideOpen, cardOpen, follow, story: { engineRef: engine, ready, stateRef: state, chronRef, chronicleShownRef, lookRef, relayoutRef: relayout, loaded: chronicle.isSuccess, followKey, clock } })
  const { ordered, chronicleOpen, setChronicleOpen, editingChronicle, setEditingChronicle, wide1360, story, storying } = front
  const shownYear = Math.floor(clock.shown)
  // Who sees it, for the owner's small eye: changed under Settings > Map.
  const chronicleShow = may(me, 'chronicle.form') ? chronicle.data?.show : undefined

  const followAgain = () => {
    const e = engine.current
    if (!e) return
    e.follow.resume()
    setFollowing(true)
    e.follow.fit(keepInView(clock.at.current, 0), true)
  }

  const addEvent = may(me, 'chronicle.form') ? <AddEventButton switchesOn={switches.data?.chronicle} parts={parts} setParts={setParts} open={!!editingChronicle} onStart={() => setEditingChronicle({ key: null })} /> : undefined

  const followLabel = focusTrack ? t('Follow {name}').replace('{name}', () => focusTrack.name) : t('Follow the family')
  return (
    <>
      <div ref={box} role="region" aria-label={t('Family map')} className="family-map map-waiting fixed inset-0 z-0" />
      {history && parts && <parts.ChronicleMapDescription entries={entries} shapes={shapes} year={clock.shown} story={storying ? story : null} showTitles={words} />}
      {isSuccess && !data.tracks.length && (
        <div className="float fixed left-1/2 top-1/2 z-10 max-w-sm -translate-x-1/2 -translate-y-1/2 p-4 text-sm text-ink-soft">
          {t('No event has both a place with coordinates and a year yet. Add coordinates to places under Places.')}
        </div>
      )}
      {/* Before the bar in the page, as it is on the screen: top left, then the bar at the bottom. */}
      {words && parts && !chronicleOpen && !sideOpen && (!cardOpen || wide1360) && (may(me, 'chronicle.form') || ordered.length > 0 || !chronicle.isSuccess) && (
        <Button variant="bare" type="button" className="chronicle-tab float" aria-label={t('Open the chronicle')} aria-controls="chronicle-panel" aria-expanded={false} onClick={() => setChronicleOpen(true)}><Newspaper size={15} aria-hidden /><span>{t('Chronicle')}</span></Button>
      )}
      {words && parts && (
        <parts.ChroniclePage entries={ordered} shapes={shapes} year={shownYear} status={chronicle.isError ? 'error' : chronicle.isSuccess ? 'ready' : 'loading'}
          owner={may(me, 'chronicle.form')} personCard={cardOpen} sideOpen={sideOpen} open={chronicleOpen} onClose={() => { setChronicleOpen(false); requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('.chronicle-tab')?.focus()) }} onAdd={() => setEditingChronicle({ key: null })} onJump={(x) => clock.seek(entryMoment(x), true)} onRetry={() => chronicle.refetch()} actions={front.actions} show={chronicleShow} />
      )}
      <MapGaps data={data} only={gapsOpen ? lineGapIds : null} open={gapsOpen || undefined} onOpen={(v) => { if (!v) setGapsOpen(false) }} />
      <MapLegend />
      <div ref={bar}>
        <TimelineBar min={range.min} max={range.max} year={clock.shown} playing={clock.playing} speed={clock.speed} show={show} counts={counts}
          events={barEvents} focus={barFocus} listen={clock.listen} chip={chip} action={addEvent}
          onSeek={clock.seek} onPlay={play} onSpeed={clock.nextSpeed}
          eras={words ? front.barEras : NO_ERAS} />
      </div>
      {parts && editingChronicle && <parts.ChronicleEditor entryKey={editingChronicle.key} year={shownYear} show={chronicleShow} onClose={() => setEditingChronicle(null)} />}
      {!following && (
        <Button variant="bar" className="map-follow float fixed z-10 text-ink" aria-label={followLabel} onClick={followAgain} title={focusTrack ? t('The camera goes back to this person and stays with them') : t('The camera goes where people are moving; pick someone on the map to follow only them')}>
          <LocateFixed size={16} aria-hidden="true" /><span>{followLabel}</span>
        </Button>
      )}
      {card && <MapPlaceCard x={card.x} y={card.y} place={card.place} year={card.year} people={card.people} onClose={closeCard} onZoom={zoomCard} onPick={(id) => { closePlace(); follow(id) }} />}
    </>
  )
}

MapView.look = warmAtlas
