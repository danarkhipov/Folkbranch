// Story focus on the map: the relatives an entry names stay in full ink and everyone else goes quiet. Split from map-view.tsx.
import { useEffect, useMemo, useState, type MutableRefObject } from 'react'
import type { Entry } from '@/lib/chronicle'
import type { ChronicleState } from './map-chronicle'
import type { useStoryClock } from './map-clock'
import type { Engine, MapState } from './map-view-support'
import type { ChronicleParts } from './use-map-family'
import { useEscape } from '@/components/hooks/use-escape'
interface Parts { engineRef: MutableRefObject<Engine | null>; ready: boolean; stateRef: MutableRefObject<MapState>; chronRef: MutableRefObject<ChronicleState>; chronicleShownRef: MutableRefObject<string>; lookRef: MutableRefObject<ChronicleParts['chronicleLook'] | null>; relayoutRef: MutableRefObject<() => void>; entries: Entry[]; loaded: boolean; followKey: string | null; clock: ReturnType<typeof useStoryClock>; chronicleOpen: boolean }

// The card in the bar takes the first Escape; the next one leaves the story.
export function useMapStory({ engineRef, ready, stateRef, chronRef, chronicleShownRef, lookRef, relayoutRef, entries, loaded, followKey, clock, chronicleOpen }: Parts) {
  // Following someone wins: the story waits under it. It ends on "The whole family", Escape, or when the clock settles outside the entry.
  const [story, setStory] = useState<string | null>(null)
  const storyEntry = story === null ? null : entries.find((x) => x.key === story) ?? null
  if (story !== null && loaded && !storyEntry) setStory(null)
  const storying = !!storyEntry && !followKey
  const concerned = useMemo(() => (storying && storyEntry ? new Set(storyEntry.people.map((l) => l.personId)) : null), [storying, storyEntry])
  useEffect(() => {
    const e = engineRef.current
    if (!ready || !e) return
    const key = concerned ? story : null
    e.map.getContainer().classList.toggle('storying', !!concerned)
    e.people.setConcerned(concerned)
    stateRef.current.apart = concerned
    stateRef.current.story = key
    chronRef.current.story = key
    chronicleShownRef.current = lookRef.current?.(chronRef.current, chronRef.current.year) ?? ''
    relayoutRef.current()
    e.trails.redraw()
    e.chronicle?.redraw()
  }, [ready, concerned]) // eslint-disable-line react-hooks/exhaustive-deps
  const settleOn = clock.onSettle, listenToClock = clock.listen
  useEffect(() => {
    if (!storyEntry) return
    const outside = (y: number) => { if (y < storyEntry.fromYear || y >= storyEntry.toYear) setStory(null) }
    const off = settleOn(outside)
    const offPlayback = clock.playing ? listenToClock(outside) : () => {}
    return () => { off(); offPlayback() }
  }, [storyEntry, settleOn, listenToClock, clock.playing])
  useEscape(() => setStory(null), { enabled: !!storyEntry && !chronicleOpen, ignoreHandled: true, unlessOpen: '[role="dialog"]' })
  return { story, setStory, storyEntry, storying }
}
