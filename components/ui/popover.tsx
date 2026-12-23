"use client"

import { ListHeader } from "./list-header"
import * as React from "react"
import { cn } from "@/lib/utils"
import { Popover as PopoverPrimitive } from "radix-ui"
import { FloatScope, useFloat, useFloatId, useOpenState } from "./float"
import { type Float } from "@/lib/floats"
import { useExclusivePanel, type PanelSurface } from "@/lib/panel-surface"

const Own = React.createContext<Float | null>(null)

function Popover({
  open: held,
  defaultOpen,
  onOpenChange,
  surface,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Root> & {
  /** The control surface the button stands on (lib/panel-surface.ts): one panel is open on it, a new one closes the old. */
  surface?: PanelSurface
}) {
  const [open, setOpen] = useOpenState(held, defaultOpen, onOpenChange)
  const node = useFloat(open, () => setOpen(false))
  useExclusivePanel(node.id, surface, "float", open, () => setOpen(false), () => { const ids: string[] = []; for (let f = node.parent; f; f = f.parent) ids.push(f.id); return ids })
  return <Own.Provider value={node}><FloatScope node={node}><PopoverPrimitive.Root data-slot="popover" open={open} onOpenChange={setOpen} {...props} /></FloatScope></Own.Provider>
}

function PopoverTrigger({
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Trigger>) {
  return <PopoverPrimitive.Trigger data-slot="popover-trigger" data-float={useFloatId()} {...props} />
}

function PopoverContent({
  listTitle, children,
  className,
  align = "center",
  sideOffset = 4,
  collisionPadding = 8,
  onCloseAutoFocus,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Content> & { listTitle?: string }) {
  const node = React.useContext(Own)
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        data-list-sheet={listTitle !== undefined ? "" : undefined}
        data-slot="popover-content"
        data-float={node?.id}
        // Closed by another one opening: the focus stays with that one.
        onCloseAutoFocus={(e) => { if (node?.dismissed) e.preventDefault(); else onCloseAutoFocus?.(e) }}
        align={align}
        sideOffset={sideOffset}
        // Flipped and shifted to stay on the screen, and never taller than the room there: it scrolls inside.
        collisionPadding={collisionPadding}
        className={cn(
          "z-50 max-h-(--radix-popover-content-available-height) w-72 overflow-y-auto origin-(--radix-popover-content-transform-origin) rounded-md border bg-popover p-4 text-popover-foreground shadow-md outline-hidden data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0",
          className
        )}
        {...props}
      >
        {listTitle !== undefined && <ListHeader title={listTitle} close={() => node?.close()} />}
        {children}
      </PopoverPrimitive.Content>
    </PopoverPrimitive.Portal>
  )
}





export {
  Popover,
  PopoverTrigger,
  PopoverContent
}
