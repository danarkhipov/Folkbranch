'use client'
// Settings → Chart style: what the chart looks like now, and the way into the window where the owner changes it.
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { useApp, useFocusId } from '@/lib/client'
import { lookSample } from '@/lib/look-sample'
import { useChartLook } from '../chart-style'
import { openLook } from '../look-host'
import { LookPreview } from '../look-preview'

export function LookSettings({ onOpen }: { onOpen: () => void }) {
  const { t, graph, me } = useApp()
  const focusId = useFocusId()
  const look = useChartLook()
  const [sample] = useState(() => lookSample(graph, focusId ?? me.personId, [[t('Grandfather'), t('Grandmother')], [t('Father'), t('Mother')], [t('Son'), t('Daughter')], [t('Grandson'), t('Granddaughter')]]))
  return (
    <div className="flex min-w-0 max-w-xl flex-col items-start gap-3 text-sm">
      <LookPreview graph={sample.near} look={look} label={t('How the chart looks now')} maxZoom={1.1} className="h-72 w-full rounded-lg border border-border" />
      <Button variant="primary" data-warm="look" onClick={() => { onOpen(); openLook() }}>{t('Change the look')}</Button>
      <p className="text-xs leading-snug text-ink-soft">{t('Only the owner changes it. Everyone who opens the archive sees the same look, and so do prints and pictures.')}</p>
    </div>
  )
}
