'use client'
import { useRef } from 'react'
import { StripBox, useStrip } from '@/components/ui/strip'
import { TabsList } from '@/components/ui/tabs'

/** The card's tabs: one line that scrolls when they do not all fit (components/ui/strip.tsx). */
export function CardTabStrip({ active, end, children }: { active: string; /** Stands at the end of the line, after the tabs. */ end?: React.ReactNode; children: React.ReactNode }) {
  const row = useRef<HTMLDivElement>(null)
  useStrip(row, active)
  return (
    <div className="panel-tabstrip">
      <StripBox row={row}><TabsList ref={row} className="strip panel-tabs justify-start">{children}</TabsList></StripBox>
      {end}
    </div>
  )
}
