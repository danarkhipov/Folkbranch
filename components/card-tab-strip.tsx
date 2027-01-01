'use client'
import { useRef, type ReactNode } from 'react'
import { useApp } from '@/lib/client'
import { StripBox, useStrip } from '@/components/ui/strip'
import { TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { CardTab } from './card-tabs'

export function CardTabStrip({ active, tabs, end }: { active: string; tabs: [CardTab, string][]; end?: ReactNode }) {
  const { t } = useApp()
  const row = useRef<HTMLDivElement>(null)
  useStrip(row, active)
  return (
    <div className="panel-tabstrip">
      <StripBox row={row}>
        <TabsList ref={row} className="strip panel-tabs justify-start">
          {tabs.map(([id, key]) => <TabsTrigger key={id} value={id} data-warm={id === 'photos' ? 'photo' : id === 'pages' ? 'pages' : undefined}>{t(key)}</TabsTrigger>)}
        </TabsList>
      </StripBox>
      {end}
    </div>
  )
}
