'use client'
// Someone who has just come in is shown what the archive can do, once on this device. Split from family-app.tsx.
import { useEffect, useState } from 'react'
import { writeStored } from '@/lib/util/stored'

const SEEN = 'folkbranch-tour'

export function useTour(wanted: boolean) {
  const [tour, setTour] = useState(false)
  useEffect(() => {
    if (!wanted) return
    // A browser that cannot say it was seen is not shown it again and again.
    try { if (localStorage.getItem(SEEN)) return } catch { return }
    const timer = setTimeout(() => setTour(true), 1200)
    return () => clearTimeout(timer)
  }, [wanted])
  return { tour, endTour: () => { setTour(false); writeStored(SEEN, '1') } }
}
