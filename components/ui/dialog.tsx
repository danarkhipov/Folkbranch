"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { CloseButton } from "@/components/ui/icon-button"
import { WindowFloat } from "@/components/ui/float"
import { Dialog as DialogPrimitive } from "radix-ui"
import { frameUp } from "@/components/ui/window-swap"

// The scrim and the box, shared with the frame that stands for a window until its file is here (window-skeleton.tsx).
export const DIALOG_OVERLAY = "fixed inset-y-0 right-0 left-[var(--dock-w,0px)] z-50 bg-black/50 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:duration-100"
export const DIALOG_BOX = "fixed top-[50%] left-[calc(var(--dock-w,0px)+var(--app-w)/2)] z-50 grid w-full grid-cols-1 max-h-[calc(var(--app-h)-1rem)] overflow-y-auto max-w-[calc(var(--app-w)-2rem)] translate-x-[-50%] translate-y-[-50%] gap-4 rounded-lg border bg-background p-6 shadow-lg outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:duration-100 sm:max-w-lg"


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
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean
}) {
  const [swapped] = React.useState(frameUp)
  return (
    <DialogPortal data-slot="dialog-portal">
      <DialogOverlay />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        className={cn(
          DIALOG_BOX,
          swapped && "animate-none!",
          className
        )}
        {...props}
      >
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
      className={cn("text-lg leading-none font-semibold", className)}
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
