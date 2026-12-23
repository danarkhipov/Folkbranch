"use client"

import * as React from "react"
import { type LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { ACTIONS, actionHint, actionLabel, useMacKeys, type Action } from "@/components/ui/actions"
import { ICON, ICON_FOR, ICON_STROKE, type ControlSize } from "@/lib/ui-tokens"

/**
 * The one control for the corner of a dialog, sheet, popover, side panel or banner: expand, collapse, full screen, and a
 * neighbour action in the same corner (more, delete). Closing is the CloseButton below, which draws the same box. Every one
 * has the same size (32 px, 44 px under a finger), radius, stroke and icon size, the same quiet look at rest, the same hover,
 * pressed, open and keyboard-focus looks, and a label that is both the aria-label and the tooltip.
 * The look is the `.dlg-ctl` rule in globals.css; tests/dialog-controls.test.ts keeps ad-hoc copies out.
 */
export type DialogControlKind = "close" | "expand" | "collapse" | "fullscreen"

/** The class alone, for a control that must stay another element (a Radix Close, a trigger). */
export const dialogControlClass = "dlg-ctl"

export type DialogControlProps = Omit<React.ComponentProps<"button">, "children"> & {
  /** What it does; sets the icon and the default label. Omit with `icon` or `action` for another action in the same row. */
  kind?: DialogControlKind
  /** A neighbour in the same corner by what it does (more, delete): the icon and the name come from the registry (actions.ts). */
  action?: Action
  /** An icon that is no action of the registry (a list, a picker). Prefer `action`. */
  icon?: LucideIcon
  /** Both the accessible name and the tooltip. Defaults to the kind's or the action's name. */
  label?: string
}

export const DialogControl = React.forwardRef<HTMLButtonElement, DialogControlProps>(function DialogControl(
  { kind, action, icon, label, className, type = "button", ...props },
  ref,
) {
  const mac = useMacKeys()
  const act: Action = action ?? (icon ? "more" : kind ?? "close")
  const Icon = icon ?? ACTIONS[act].icon
  const name = label ?? actionLabel(act)
  return (
    <button
      ref={ref}
      type={type}
      data-dlg-control=""
      data-kind={kind ?? (icon || action ? "action" : "close")}
      data-action={icon && !action ? undefined : act}
      aria-label={name}
      title={actionHint(act, name, mac)}
      className={cn(dialogControlClass, className)}
      {...props}
    >
      <Icon size={16} strokeWidth={2} aria-hidden />
    </button>
  )
})

/** What a CloseButton takes away: a window (close), a notice (dismiss), a token (remove), a value (clear), a mode (stop). All draw X. */
export type CloseAction = "close" | "dismiss" | "remove" | "clear" | "stop"
export type CloseButtonProps = Omit<React.ComponentProps<"button">, "children"> & {
  action?: CloseAction
  /** The name, when the default word needs context ("Close the legend", "Remove: Anna"). */
  label?: string
  /**
   * corner: the corner of a dialog, panel, popover, banner, toast (32 px, 44 under a finger; the `.dlg-ctl` look).
   * inline: inside a chip or a field (16 px, 44 under a finger, round).
   */
  size?: "corner" | "inline"
}

/**
 * The one control that closes or takes something away without destroying it: the X of every dialog, panel, popover, banner and
 * toast, of a removable chip and of a field's "clear". Same icon (X, from the registry), same name, same focus ring and the same
 * keyboard behaviour (a real button: Enter and Space press it; Escape is the surface's own, which calls the same onClick).
 */
export const CloseButton = React.forwardRef<HTMLButtonElement, CloseButtonProps>(function CloseButton(
  { action = "close", label, size = "corner", className, type = "button", ...props },
  ref,
) {
  const Icon = ACTIONS[action].icon
  const name = label ?? actionLabel(action)
  return (
    <button
      ref={ref}
      type={type}
      data-kit="close-button"
      data-dlg-control={size === "corner" ? "" : undefined}
      data-kind={size === "corner" ? "close" : undefined}
      data-action={action}
      aria-label={name}
      title={name}
      className={cn(
        size === "corner" ? dialogControlClass : "grid size-4 flex-none place-items-center rounded-full hover:bg-black/10 pointer-coarse:size-11",
        className,
      )}
      {...props}
    >
      <Icon size={size === "corner" ? 16 : ICON.sm - 2} strokeWidth={ICON_STROKE} aria-hidden />
    </button>
  )
})

/** Sizes of an IconButton: the control heights of the kit; the icon grows with it. */
export type IconButtonSize = ControlSize
type IconButtonName =
  /** What it does, from the registry (actions.ts): the icon, the name, the tooltip (with its shortcut) and the tone. */
  | { action: Action; "aria-label"?: string; icon?: undefined }
  /** An icon that is no action of the registry, with its name. Required: an icon alone says nothing to a screen reader. */
  | { action?: undefined; "aria-label": string; icon?: LucideIcon }
export type IconButtonProps = Omit<React.ComponentProps<"button">, "children" | "aria-label"> & IconButtonName & {
  /** Your own drawing as children when it is not a Lucide icon. */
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
  { icon, action, size = "sm", tone, pressed, reveal, className, children, title, type = "button", "aria-label": ariaLabel, ...props },
  ref,
) {
  const mac = useMacKeys()
  const spec = action ? ACTIONS[action] : null
  const Icon = icon ?? spec?.icon
  const name = ariaLabel ?? (action ? actionLabel(action) : "")
  const look = tone ?? (spec && "tone" in spec ? spec.tone : undefined) ?? "quiet"
  return (
    <Button
      ref={ref as React.Ref<HTMLButtonElement>}
      variant="ghost"
      size={size}
      icon
      type={type}
      title={title ?? (action ? actionHint(action, name, mac) : name)}
      aria-label={name}
      data-kit="icon-button"
      data-action={action}
      aria-pressed={pressed}
      className={cn(
        "rounded-control",
        TONE[look],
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
