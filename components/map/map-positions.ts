// Where each person is at a moment, kept while the answer cannot change. Split from map-view.tsx.
import { useMemo, useRef, type MutableRefObject } from 'react'
import { lifeSpan, positionAt, trackLegs, type Position, type Track } from '@/lib/map/map-timeline'

/** What the placer reads and fills in: the tracks shown, what is shown, and the map of positions. */
export interface PlaceState { show: string; tracks: Track[]; positions: Map<string, Position | null> }

/**
 * Where each person is, worked out once and kept while the answer cannot change: someone standing at a stop stays
 * there until the next journey leaves, and a traveller is worked out anew on every frame. The map is filled in
 * place rather than made again, so a play does not make two thousand entries a frame.
 */
export function usePlacer(stateRef: MutableRefObject<PlaceState>, departedRef: MutableRefObject<boolean>) {
  const cacheRef = useRef(new WeakMap<Track, { from: number; until: number; p: Position | null }>())
  return useMemo(() => {
    const positionNow = (tr: Track, y: number): Position | null => {
      const cache = cacheRef.current
      const kept = cache.get(tr)
      if (kept && y >= kept.from && y < kept.until) return kept.p
      const [start, end] = lifeSpan(tr)
      const p = positionAt(tr, y, departedRef.current)
      let until: number
      if (!p) until = y < start ? start : Infinity
      else if (p.gone) until = Infinity
      else if (p.leg) until = Math.min(p.leg.arrive, end + 1)
      else {
        // A journey leaves from the stop they stand at; until then they are exactly where they are now.
        const next = trackLegs(tr).find((l) => l.from === p.at)
        until = Math.min(next ? next.leave : Infinity, end + 1)
      }
      cache.set(tr, { from: y, until, p })
      return p
    }
    return {
      /** The answers kept are let go (the people shown changed, or the dead were kept or let go). */
      reset: () => { cacheRef.current = new WeakMap() },
      /** Where everyone shown is at a moment. */
      place: (y: number) => {
        const st = stateRef.current, out = st.positions
        // Only the moment is shown as events, not faces: nothing to place. The cache goes with the emptied map.
        if (st.show === 'events') {
          if (out.size) { out.clear(); cacheRef.current = new WeakMap() }
          return out
        }
        const cache = cacheRef.current
        for (const tr of st.tracks) {
          // A kept answer is already in the map from the frame that worked it out: nothing to write again.
          const kept = cache.get(tr)
          if (kept && y >= kept.from && y < kept.until) continue
          const p = positionNow(tr, y)
          if (p) out.set(tr.personId, p)
          else out.delete(tr.personId)
        }
        return out
      },
    }
  }, [stateRef, departedRef])
}
