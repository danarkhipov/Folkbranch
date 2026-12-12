"use client"

import * as React from "react"
import { Expand, Maximize2, Minimize2, X, type LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { translate } from "@/lib/i18n"
import { pageLang } from "@/lib/languages"
import { Button } from "@/components/ui/button"
import { ICON, ICON_FOR, ICON_STROKE, type ControlSize } from "@/lib/ui-tokens"

/**
 * The one control for the corner of a dialog, sheet, popover, side panel or banner: close, expand, collapse, full
 * screen. Every one has the same size (32 px, 44 px under a finger), radius, stroke and icon size, the same quiet look
 * at rest, the same hover, pressed, open and keyboard-focus looks, and a label that is both the aria-label and the tooltip.
 * The look is the `.dlg-ctl` rule in globals.css; tests/dialog-controls.test.ts keeps ad-hoc copies out.
 */
export type DialogControlKind = "close" | "expand" | "collapse" | "fullscreen"

const ICONS: Record<DialogControlKind, LucideIcon> = { close: X, expand: Maximize2, collapse: Minimize2, fullscreen: Expand }

/** Works on the sign-in screens too, where there is no app context yet. */
const wording = (kind: DialogControlKind) => {
  const lang = typeof document === "undefined" ? null : pageLang()
  if (kind === "expand") return lang ? translate(lang, "Expand") : "Expand"
  if (kind === "collapse") return lang ? translate(lang, "Collapse") : "Collapse"
  if (kind === "fullscreen") return lang ? translate(lang, "Full screen") : "Full screen"
  return lang ? translate(lang, "Close") : "Close"
}

/** The class alone, for a control that must stay another element (a Radix Close, a trigger). */
export const dialogControlClass = "dlg-ctl"

export type DialogControlProps = Omit<React.ComponentProps<"button">, "children"> & {
  /** What it does; sets the icon and the default label. Omit with `icon` for another action in the same row. */
  kind?: DialogControlKind
  /** Another icon for a neighbour in the same corner (more, delete). */
  icon?: LucideIcon
  /** Both the accessible name and the tooltip. Defaults to the kind's word. */
  label?: string
}

export const DialogControl = React.forwardRef<HTMLButtonElement, DialogControlProps>(function DialogControl(
  { kind, icon, label, className, type = "button", ...props },
  ref,
) {
  const Icon = icon ?? ICONS[kind ?? "close"]
  const name = label ?? wording(kind ?? "close")
  return (
    <button
      ref={ref}
      type={type}
      data-dlg-control=""
      data-kind={kind ?? (icon ? "action" : "close")}
      aria-label={name}
      title={name}
      className={cn(dialogControlClass, className)}
      {...props}
    >
      <Icon size={16} strokeWidth={2} aria-hidden />
    </button>
  )
})

/** Sizes of an IconButton: the control heights of the kit; the icon grows with it. */
export type IconButtonSize = ControlSize
export type IconButtonProps = Omit<React.ComponentProps<"button">, "children" | "aria-label"> & {
  /** What it does: the accessible name and the tooltip. Required, an icon alone says nothing to a screen reader. */
  "aria-label": string
  /** The icon, drawn at the kit's size and stroke. Or pass your own as children when it is not a Lucide icon. */
  icon?: LucideIcon
  children?: React.ReactNode
  size?: IconButtonSize
  /** quiet: grey, darkens on hover (default). danger: turns red on hover (remove, delete). accent: rust. */
  tone?: "quiet" | "danger" | "accent"
  /** The button is on: filled (a toggle that is pressed). Sets aria-pressed too when given a boolean. */
  pressed?: boolean
  /** Shown only while the row it sits in is hovered or focused (and always on a touch screen). The row must be `group`. */
  reveal?: boolean
}

const TONE: Record<NonNullable<IconButtonProps["tone"]>, string> = {
  quiet: "text-ink-faint hover:bg-accent hover:text-ink",
  danger: "text-ink-faint hover:bg-destructive/10 hover:text-destructive",
  accent: "text-rust hover:bg-accent",
}

/**
 * The one button that is only an icon (remove, edit, more, toggle a list): 28, 32, 36 or 44 px square, one radius, one
 * stroke, one hover per tone, a required label. A corner control of a dialog or panel is a DialogControl instead.
 */
export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { icon: Icon, size = "sm", tone = "quiet", pressed, reveal, className, children, title, type = "button", ...props },
  ref,
) {
  const name = props["aria-label"]
  return (
    <Button
      ref={ref as React.Ref<HTMLButtonElement>}
      variant="ghost"
      size={size}
      icon
      type={type}
      title={title ?? name}
      data-kit="icon-button"
      aria-pressed={pressed}
      className={cn(
        "rounded-control",
        TONE[tone],
        pressed && "bg-accent text-ink",
        reveal && "opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100",
        className,
      )}
      {...props}
    >
      {Icon ? <Icon size={ICON[ICON_FOR[size]]} strokeWidth={ICON_STROKE} aria-hidden /> : children}
    </Button>
  )
})
