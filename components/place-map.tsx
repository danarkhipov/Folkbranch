'use client'
import { useEffect, useMemo, useState } from 'react'
import { lazyPart } from './lazy'
import { loadPlaceMap, isOnLand, loadLand, type Land } from './map/places'

export const PlaceMap = lazyPart(loadPlaceMap, { frame: 'fill', rank: 24 })

export function useLandAt() {
  // The coast is only needed to tell a sea point from a harbour: without it the other checks still work.
  const [land, setLand] = useState<Land | null>(null)
  useEffect(() => {
    let live = true
    loadLand().then((l) => { if (live) setLand(l) }).catch(() => {})
    return () => { live = false }
  }, [])
  return useMemo(() => (land ? (a: number, b: number) => isOnLand(a, b, land) : null), [land])
}
