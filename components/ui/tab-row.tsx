'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { TabsList, TabsTrigger } from './tabs'

/**
 * Tabs in one row that never squeeze: each is as wide as its words, and shares what room is left over. When they do not all
 * fit, the row goes sideways, stops at a tab, fades at the edge that has more, and keeps the chosen tab in sight.
 */
export function TabRow<T extends string>({ label, value, tabs, className }: { label: string; value: T; tabs: readonly { value: T; label: ReactNode }[]; className?: string }) {
  const row = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState({ left: false, right: false })
  const read = () => {
    const el = row.current!, left = el.scrollLeft > 1, right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1
    setMore((now) => (now.left === left && now.right === right ? now : { left, right }))
  }
  useEffect(() => {
    const watch = new ResizeObserver(read)
    watch.observe(row.current!)
    return () => watch.disconnect()
  }, [])
  useEffect(() => {
    const el = row.current!, on = el.querySelector<HTMLElement>('[data-state=active]')
    if (!on) return
    // Only this row moves: scrollIntoView would take everything around it along. A little of the next tab stays in sight.
    const left = on.offsetLeft - 24, right = on.offsetLeft + on.offsetWidth + 24
    if (left < el.scrollLeft) el.scrollTo({ left })
    else if (right > el.scrollLeft + el.clientWidth) el.scrollTo({ left: right - el.clientWidth })
  }, [value])
  const fade = `linear-gradient(to right, ${more.left ? 'transparent' : '#000'}, #000 20px, #000 calc(100% - 20px), ${more.right ? 'transparent' : '#000'})`
  return (
    <div ref={row} data-kit="tab-row" onScroll={read} className={cn('relative snap-x snap-proximity overflow-x-auto overscroll-x-contain rounded-lg bg-muted [scrollbar-width:none] [&::-webkit-scrollbar]:hidden', className)} style={more.left || more.right ? { maskImage: fade, WebkitMaskImage: fade } : undefined}>
      <TabsList aria-label={label} className="flex w-max min-w-full max-w-none">
        {tabs.map((x) => <TabsTrigger key={x.value} value={x.value} className="h-(--h-sm) flex-[1_0_auto] snap-start px-2.5 pointer-coarse:h-11">{x.label}</TabsTrigger>)}
      </TabsList>
    </div>
  )
}
