'use client'
// The relationship lines on the chart: the chosen one, what a hover lights, and putting away what left the view. Split
// from graph-canvas.tsx.
import { useEffect, useMemo } from 'react'
import { setVisibleTieLegend } from '@/lib/chart-layers'
import { tieLegendOf, type TiePos } from '@/lib/graph/ties'
import { pairKey } from './graph-parts'

export function useTieLight({ visibleTies, selectedTieId, hoveredTie, setHoveredTie, hoveredPerson, hotPairs, canEdit, setSel, tipTieId, dropTip }: {
  visibleTies: TiePos[]; selectedTieId: string | null; hoveredTie: TiePos | null; setHoveredTie: (tie: TiePos | null) => void
  hoveredPerson: string | null; hotPairs: Set<string>; canEdit: boolean; setSel: (sel: null) => void; tipTieId: string | undefined; dropTip: () => void
}) {
  const selectedTie = selectedTieId ? visibleTies.find((pos) => pos.id === selectedTieId && !pos.stub) : undefined
  const litTie = hoveredTie && visibleTies.includes(hoveredTie) ? hoveredTie.tie : null
  const { litPairs, litEnds } = useMemo(() => {
    const pairs = new Set(hotPairs), ends = new Set<string>()
    for (const { tie } of visibleTies) {
      if (tie === litTie || tie.aId === hoveredPerson || tie.bId === hoveredPerson) {
        pairs.add(pairKey(tie.aId, tie.bId)); ends.add(tie.aId); ends.add(tie.bId)
      }
    }
    return { litPairs: pairs, litEnds: ends }
  }, [hotPairs, litTie, visibleTies, hoveredPerson])
  useEffect(() => {
    if (selectedTieId && (!selectedTie || !canEdit)) setSel(null)
    if (hoveredTie && !visibleTies.includes(hoveredTie)) setHoveredTie(null)
  }, [canEdit, selectedTieId, selectedTie, setSel, hoveredTie, visibleTies, setHoveredTie])
  useEffect(() => { setVisibleTieLegend(tieLegendOf(visibleTies)) }, [visibleTies])
  useEffect(() => () => setVisibleTieLegend(), [])
  useEffect(() => {
    if (tipTieId && !visibleTies.some((pos) => pos.id === tipTieId)) dropTip()
  }, [tipTieId, visibleTies]) // eslint-disable-line react-hooks/exhaustive-deps
  return { selectedTie, litTie, litPairs, litEnds }
}
