'use client'
import { startTransition, useEffect, useState } from 'react'
import { selectedId, subscribeSelection } from '@/lib/selection'

const onMap = () => new URLSearchParams(location.search).get('view') === 'map'

/**
 * The selected person as the chart and the bars follow it: the same one as the store's (lib/selection.ts), taken a moment
 * after the card has drawn. On the map the card's switch must change in the same frame, so nothing waits there.
 */
export function useFollowedSelection() {
  const [id, setId] = useState(selectedId)
  useEffect(() => {
    const follow = () => { if (onMap()) setId(selectedId()); else startTransition(() => setId(selectedId())) }
    follow()
    return subscribeSelection(follow)
  }, [])
  return id
}
