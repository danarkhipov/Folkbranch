'use client'
import type { ReactNode } from 'react'
import { TabsStrip, TabsTrigger } from './tabs'

export function TabRow<T extends string>({ label, value, tabs, className }: { label: string; value: T; tabs: readonly { value: T; label: ReactNode }[]; className?: string }) {
  return (
    <TabsStrip value={value} aria-label={label} className={className}>
      {tabs.map((x) => <TabsTrigger key={x.value} value={x.value} className="h-(--h-sm) px-2.5 pointer-coarse:h-11">{x.label}</TabsTrigger>)}
    </TabsStrip>
  )
}
