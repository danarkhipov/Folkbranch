"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { Tabs as TabsPrimitive } from "radix-ui"
import { SEGMENT, SEGMENT_TRACK } from "./segmented"
import { StripBox, useStrip } from "./strip"

/** Tabs: the same pill track and segment as Segmented, because a tab and a choice of a few are one look. The focus ring is drawn inside the tab (a row that scrolls would cut it). */
function Tabs({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return <TabsPrimitive.Root data-slot="tabs" className={cn("flex flex-col gap-2", className)} {...props} />
}

function TabsList({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.List>) {
  return <TabsPrimitive.List data-slot="tabs-list" className={cn(SEGMENT_TRACK, className)} {...props} />
}

/** The tabs of a narrow panel in one line that scrolls when they do not all fit (components/ui/strip.tsx), never in two rows. Give it the chosen tab as `value`. */
function TabsStrip({ value, className, ...props }: React.ComponentProps<typeof TabsPrimitive.List> & { value: string | undefined }) {
  const row = React.useRef<HTMLDivElement>(null)
  useStrip(row, value ?? "")
  return <StripBox row={row} className={className}><TabsPrimitive.List ref={row} data-slot="tabs-list" className={cn(SEGMENT_TRACK, "strip w-full justify-start")} {...props} /></StripBox>
}

function TabsTrigger({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return <TabsPrimitive.Trigger data-slot="tabs-trigger" className={cn(SEGMENT, "flex-1 px-2", className)} {...props} />
}

function TabsContent({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content data-slot="tabs-content" className={cn("flex-1 outline-none", className)} {...props} />
}

export { Tabs, TabsList, TabsStrip, TabsTrigger, TabsContent }
