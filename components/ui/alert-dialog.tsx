"use client"

// A question that needs an answer before anything else happens ("Delete this photo?"): Radix AlertDialog, ported from shadcn/ui's
// alert-dialog (registry new-york-v4) onto the kit's dialog frame (centred in the app beside the assistant dock, the kit's Button).
// role=alertdialog, focus goes to the answer, Escape and Cancel answer no, a click outside does nothing (it must be answered).
import * as React from "react"
import { AlertDialog as AlertPrimitive } from "radix-ui"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { WindowFloat } from "@/components/ui/float"
import { useReturnFocus } from "@/components/ui/return-focus"

const AlertDialog = AlertPrimitive.Root

function AlertDialogContent({ className, children, onCloseAutoFocus, ...props }: React.ComponentProps<typeof AlertPrimitive.Content>) {
  const back = useReturnFocus(onCloseAutoFocus)
  return (
    <AlertPrimitive.Portal>
      <AlertPrimitive.Overlay className="fixed inset-y-0 right-0 left-[var(--dock-w,0px)] z-50 bg-black/50 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:duration-100" />
      <AlertPrimitive.Content
        data-kit="alert-dialog"
        className={cn(
          "fixed top-[50%] left-[calc(var(--dock-w,0px)+var(--app-w)/2)] z-50 grid w-full grid-cols-1 max-h-[calc(var(--app-h)-1rem)] overflow-y-auto max-w-[calc(var(--app-w)-2rem)] translate-x-[-50%] translate-y-[-50%] gap-4 rounded-lg border bg-background p-6 shadow-lg outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:duration-100 sm:max-w-sm",
          className,
        )}
        {...props}
        onCloseAutoFocus={back.onCloseAutoFocus}
      >
        {back.marker}
        {children}
        <WindowFloat ask />
      </AlertPrimitive.Content>
    </AlertPrimitive.Portal>
  )
}

function AlertDialogTitle({ className, ...props }: React.ComponentProps<typeof AlertPrimitive.Title>) {
  return <AlertPrimitive.Title className={cn("font-serif text-lg font-medium", className)} {...props} />
}
function AlertDialogDescription({ className, ...props }: React.ComponentProps<typeof AlertPrimitive.Description>) {
  return <AlertPrimitive.Description className={cn("text-sm text-ink-soft", className)} {...props} />
}

export type ConfirmDialogProps = {
  open: boolean
  /** The question. */
  title: React.ReactNode
  /** What follows from it, under the question. */
  note?: React.ReactNode
  /** The words of the answer that goes ahead ("Delete"). */
  action: string
  /** The words of the way out ("Cancel"). */
  cancel: string
  /** A destructive answer is red (default); a plain one (`tone="plain"`) is ink. */
  tone?: "danger" | "plain"
  onAnswer: (yes: boolean) => void
}

/** The one confirmation of the app: a question, a note, [Cancel] [Action]. The action has focus; Escape and Cancel say no. */
function ConfirmDialog({ open, title, note, action, cancel, tone = "danger", onAnswer }: ConfirmDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={(o) => { if (!o) onAnswer(false) }}>
      <AlertDialogContent>
        <AlertDialogTitle>{title}</AlertDialogTitle>
        {note ? <AlertDialogDescription>{note}</AlertDialogDescription> : <AlertPrimitive.Description className="sr-only">{title}</AlertPrimitive.Description>}
        <div className="mt-2 flex justify-end gap-2">
          <AlertPrimitive.Cancel asChild><Button variant="secondary">{cancel}</Button></AlertPrimitive.Cancel>
          <AlertPrimitive.Action asChild><Button variant="primary" tone={tone === "danger" ? "danger" : undefined} autoFocus onClick={(e) => { e.preventDefault(); onAnswer(true) }}>{action}</Button></AlertPrimitive.Action>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  )
}

export { AlertDialog, AlertDialogContent, AlertDialogTitle, AlertDialogDescription, ConfirmDialog }
