"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { CloseButton } from "@/components/ui/icon-button"
import { WindowFloat } from "@/components/ui/float"
import { Dialog as DialogPrimitive } from "radix-ui"
import { frameUp } from "@/components/ui/window-swap"
import { useReturnFocus } from "@/components/ui/return-focus"

// The scrim and the box, shared with the frame that stands for a window until its file is here (window-skeleton.tsx).
export const DIALOG_OVERLAY = "fixed inset-y-0 right-0 left-[var(--dock-w,0px)] z-50 bg-black/50 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:duration-100"
export const DIALOG_BOX = "fixed top-[50%] left-[calc(var(--dock-w,0px)+var(--app-w)/2)] z-50 grid w-full grid-cols-1 max-h-[calc(var(--app-h)-2rem)] overflow-y-auto max-w-[calc(var(--app-w)-2rem)] translate-x-[-50%] translate-y-[-50%] gap-4 rounded-lg border bg-background p-6 shadow-lg outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:duration-100 sm:max-w-lg"

const wide = (px: number) => `sm:max-w-[min(${px}px,calc(var(--app-w)-2rem))]`
/**
 * How wide a window is, from 640 px up; below that every window keeps the same side margins. `md` (32rem) is the default.
 * The frame that stands in while a window's file comes reads the same table (components/window-frames.tsx).
 */
export const DIALOG_SIZES = {
  sm: "sm:max-w-[min(28rem,calc(var(--app-w)-2rem))]",
  md: "",
  xl: "sm:max-w-[min(36rem,calc(var(--app-w)-2rem))]",
  "2xl": "sm:max-w-[min(42rem,calc(var(--app-w)-2rem))]",
  "3xl": "sm:max-w-[min(48rem,calc(var(--app-w)-2rem))]",
  "4xl": "sm:max-w-[min(56rem,calc(var(--app-w)-2rem))]",
  chart: wide(860),
  file: wide(1000),
  photo: wide(1120),
  text: wide(1200),
  /** Nearly the whole screen, also on a phone: the print and the chart-style windows. */
  screen: "max-w-[calc(var(--app-w)-1rem)] sm:max-w-[min(1280px,calc(var(--app-w)-1rem))]",
} as const
export type DialogSize = keyof typeof DIALOG_SIZES
/** The top row of a flush window: its title and what stands beside it. */
export const DIALOG_BAR = "flex flex-none items-center gap-2 border-b border-border py-1.5 pl-4 pr-2"
/** A window that lays out its own insides to the edges. */
export const DIALOG_FLUSH = "gap-0 overflow-hidden p-0"


function Dialog({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}


function DialogPortal({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}


/** The buttons of the bars that stand behind a window's dimmed page. */
const BAR_BUTTONS = "nav.main-bar button, .view-tools button, .bottom-row button"

/**
 * A press on the dimmed page that lands on a button of the bars closes the window (Radix does that) and then presses the button,
 * so that Search, then History is one press on History, not two: the first only closed the window. It waits for the window to go,
 * and does nothing when the window stays (it asked first about something unsaved).
 */
function passToBars(e: React.PointerEvent<HTMLElement>) {
  if (e.button > 0) return
  // By where they stand: the page behind a modal window does not take presses, so it is not asked what is under the point.
  const button = [...document.querySelectorAll<HTMLButtonElement>(BAR_BUTTONS)].find((el) => {
    const r = el.getBoundingClientRect()
    return r.width > 0 && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom
  })
  // The button that opened this window (it says it is expanded) only closes it: pressing it again must not open the window anew.
  if (!button || button.disabled || button.getAttribute("aria-expanded") === "true" || button.closest("[data-slot=dialog-content]")) return
  const content = document.querySelector("[data-slot=dialog-content]")
  // Under a finger the window goes at the click, after the finger is up: wait for it, a little while.
  let waited = 0
  const wait = () => {
    if (!content?.isConnected || content.getAttribute("data-state") !== "open") { if (button.isConnected) button.click(); return }
    if ((waited += 40) < 700) setTimeout(wait, 40)
  }
  setTimeout(wait, 40)
}

function DialogOverlay({
  className,
  onPointerDown,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  // Taking the place of its own frame, it is already there: nothing fades in again.
  const [swapped] = React.useState(frameUp)
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn(
        DIALOG_OVERLAY,
        swapped && "animate-none!",
        className
      )}
      onPointerDown={(e) => { onPointerDown?.(e); if (!e.defaultPrevented) passToBars(e) }}
      {...props}
    />
  )
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  onCloseAutoFocus,
  size = "md",
  flush,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean
  size?: DialogSize
  flush?: boolean
}) {
  const [swapped] = React.useState(frameUp)
  const back = useReturnFocus(onCloseAutoFocus)
  return (
    <DialogPortal data-slot="dialog-portal">
      <DialogOverlay />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        className={cn(
          DIALOG_BOX,
          DIALOG_SIZES[size],
          flush && DIALOG_FLUSH,
          swapped && "animate-none!",
          className
        )}
        {...props}
        onCloseAutoFocus={back.onCloseAutoFocus}
      >
        {back.marker}
        {children}
        <WindowFloat />
        {showCloseButton && (
          <DialogPrimitive.Close asChild>
            <CloseButton data-slot="dialog-close" className="absolute top-3 right-3" />
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPortal>
  )
}



function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("font-serif text-lg font-medium", className)}
      {...props}
    />
  )
}


function DialogDescription({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return <DialogPrimitive.Description data-slot="dialog-description" {...props} />
}

export {
  Dialog,
  DialogDescription,
  DialogContent,
  DialogTitle
}
