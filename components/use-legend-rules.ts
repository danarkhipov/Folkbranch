'use client'
// What the legend does to the rest, and the rest to it. Split from family-app.tsx.
import { useEffect, useRef } from 'react'
import { setLegendOpen, useLegendOpen } from '@/lib/legend-open'
import { useExclusivePanel } from '@/lib/panel-surface'
import { appAtLeast } from '@/lib/app-box'
import type { Person } from '@/lib/types'
import { useLegendRoom } from './use-bar-room'
import type { Side } from './chart-bars'

const closeLegend = () => { setLegendOpen('chart', false); setLegendOpen('map', false) }

export function useLegendRules({ mapOn, mapCard, focusId, focused, side, cardWidth, focus, closeSide }: {
  mapOn: boolean; mapCard: boolean; focusId: string | null; /** The selected person, when the archive has them. */ focused: Person | undefined
  side: Side; cardWidth: number; focus: (id: string | null) => void; closeSide: () => void
}) {
  // On a phone the card is a sheet over the whole screen: opening the legend puts the card away, as opening the chat does.
  const shown = useLegendOpen(mapOn ? 'map' : 'chart')
  useExclusivePanel('legend', 'view', 'side', shown, closeLegend)
  const was = useRef(shown)
  useEffect(() => { if (shown && !was.current && window.innerWidth <= 640) focus(null); was.current = shown }, [shown]) // eslint-disable-line react-hooks/exhaustive-deps
  useLegendRoom({ shown, side, cardWidth, closeSide })
  // The legend sits beside the rail, which keeps left of an open card: where the screen is not wide it would crowd the people, so a card opening closes it.
  useEffect(() => {
    if (focused && !focused.hidden && (!mapOn || mapCard) && !appAtLeast(1280)) closeLegend()
  }, [focused, focusId, mapOn, mapCard])
}
