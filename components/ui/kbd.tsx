"use client"

// A key or a shortcut written in the UI (a menu item's end, a hint): shadcn/ui's kbd (registry new-york-v4) on the kit's tokens.
// `keys` takes the registry's form ("mod+shift+Z") and writes it as this keyboard does (⌘⇧Z on a Mac, Ctrl+Shift+Z elsewhere).
import * as React from "react"
import { cn } from "@/lib/utils"
import { keysLabel, useMacKeys } from "@/components/ui/actions"

export function Kbd({ keys, className, children, ...props }: React.ComponentProps<"kbd"> & { keys?: string }) {
  const mac = useMacKeys()
  return (
    <kbd data-kit="kbd" className={cn("inline-flex h-5 min-w-5 flex-none items-center justify-center rounded-chip bg-muted px-1 font-sans text-xs font-medium text-ink-soft select-none", className)} {...props}>
      {keys ? keysLabel(keys, mac) : children}
    </kbd>
  )
}
