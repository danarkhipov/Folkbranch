"use client"

import * as React from "react"
import { Command as CommandPrimitive } from "cmdk"
import { useWords } from "@/lib/client"
import { cn } from "@/lib/utils"
import { SearchField } from "./search-field"
import { useScrollEdges } from "./scroll-edges"


function Command({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive>) {
  return (
    <CommandPrimitive
      data-slot="command"
      className={cn(
        "flex h-full w-full flex-col overflow-hidden rounded-md bg-popover text-popover-foreground",
        className
      )}
      {...props}
    />
  )
}


function CommandInput({ className, value, onValueChange, ...props }: Omit<React.ComponentProps<typeof SearchField>, 'command' | 'value' | 'onValueChange'> & {
  value?: string
  onValueChange?: (value: string) => void
}) {
  const [query, setQuery] = React.useState('')
  return (
    <div data-slot="command-input-wrapper" className={cn("shrink-0 p-1.5", className)}>
      <SearchField command value={value ?? query} onValueChange={onValueChange ?? setQuery} {...props} />
    </div>
  )
}

function CommandList({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.List>) {
  // cmdk names the list in English unless it is told otherwise.
  const t = useWords()?.t ?? ((s: string) => s)
  const box = React.useRef<HTMLDivElement>(null)
  useScrollEdges(box, "y")
  return (
    <CommandPrimitive.List
      label={t('Suggestions')}
      ref={box}
      data-slot="command-list"
      className={cn(
        "edge-y max-h-[300px] scroll-py-1 overflow-x-hidden overflow-y-auto",
        className
      )}
      {...props}
    />
  )
}

function CommandEmpty({
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Empty>) {
  return (
    <CommandPrimitive.Empty
      data-slot="command-empty"
      className="py-6 text-center text-sm"
      {...props}
    />
  )
}



function CommandItem({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Item>) {
  return (
    <CommandPrimitive.Item
      data-slot="command-item"
      className={cn(
        "relative flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden select-none pointer-coarse:text-base data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50 data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-muted-foreground",
        className
      )}
      {...props}
    />
  )
}


export {
  Command,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandItem
}
