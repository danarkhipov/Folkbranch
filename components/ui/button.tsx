import * as React from "react"
import { cn } from "@/lib/utils"
import { Slot } from "radix-ui"
import { Loader2Icon, type LucideIcon } from "lucide-react"
import { ICON, ICON_FOR, ICON_STROKE, type ControlSize } from "@/lib/ui-tokens"

/**
 * The one button of the app. What a button looks like is decided here and nowhere else: pick a variant (what kind of
 * action it is) and a size (how tall); never restyle one with classes. Sizes are the control heights of the kit
 * (xs 28, sm 32, md 36, lg 44; on a touch screen all but lg grow to 44, see --h-* in globals.css).
 *
 *   primary    the main action of a dialog or form (filled ink; tone="danger" fills it red for a destructive confirm)
 *   secondary  a second action next to it: Cancel, Export, Add (white, bordered)
 *   ghost      a quiet action with no frame until hovered
 *   danger     a destructive action that is not the main one (red text, bordered)
 *   bar        a button in a toolbar, bar or dialog row (no frame, `on` fills it; the `.bar-btn` rules in globals.css)
 *   pill       a small round bordered button (a suggestion, a filter)
 *   dashed     a dashed button that adds something (the "+ Add" of a list)
 *   link       text that acts: no frame, no underline at rest (underlined on hover and focus, so it is not taken for a page's address)
 *   bare       the clickable area of a row, a card or a picture: no look of its own, the container draws it (a person row, a
 *              swatch, a histogram bin). Use it only where the look comes from the thing the button is part of.
 * Icons come with `leading` / `trailing` (a Lucide icon, sized and stroked by the kit); an icon-only button is `icon`
 * with an aria-label, or better the IconButton.
 */
export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "bar" | "pill" | "dashed" | "link" | "bare"
export type ButtonSize = ControlSize

type Look = { variant?: ButtonVariant; size?: ButtonSize; icon?: boolean; on?: boolean; tone?: "danger" | "accent" }

const HEIGHT_CLASS: Record<ButtonSize, string> = { xs: "h-(--h-xs)", sm: "h-(--h-sm)", md: "h-(--h-md)", lg: "h-(--h-lg)" }
const WIDTH_CLASS: Record<ButtonSize, string> = { xs: "w-(--h-xs)", sm: "w-(--h-sm)", md: "w-(--h-md)", lg: "w-(--h-lg)" }
const MIN_WIDTH_CLASS: Record<ButtonSize, string> = { xs: "min-w-(--h-xs)", sm: "min-w-(--h-sm)", md: "min-w-(--h-md)", lg: "min-w-(--h-lg)" }
const PAD: Record<ButtonSize, string> = { xs: "px-2", sm: "px-3", md: "px-4", lg: "px-6" }
const PAD_TIGHT: Record<ButtonSize, string> = { xs: "px-2", sm: "px-2.5", md: "px-[9px]", lg: "px-4" }
const PAD_PILL: Record<ButtonSize, string> = { xs: "px-3", sm: "px-3", md: "px-3", lg: "px-4" }

const BASE = "inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-colors [&_svg]:pointer-events-none [&_svg]:shrink-0"
const SOLID = "rounded-control font-medium gap-2 disabled:pointer-events-none disabled:opacity-40 aria-disabled:cursor-default aria-disabled:opacity-40 aria-invalid:border-destructive"
const SOLID_ICON = "[&_svg:not([class*='size-'])]:size-4"
const SOLID_ICON_XS = "[&_svg:not([class*='size-'])]:size-3.5"

/** The classes of a button's look. Use `<Button>`; this is for the few places that must keep another element (a label, a link). */
export function buttonVariants({ variant = "primary", size = "md", icon = false, on = false, tone }: Look = {}) {
  const text = size === "xs" ? "text-xs" : "text-sm"
  switch (variant) {
    case "bare":
      return ""
    case "primary":
      return cn(BASE, SOLID, size === "xs" ? SOLID_ICON_XS : SOLID_ICON, text, HEIGHT_CLASS[size], icon ? cn(WIDTH_CLASS[size], "px-0") : PAD[size],
        tone === "danger" ? "bg-destructive text-white hover:bg-destructive/90" : "bg-primary text-primary-foreground hover:bg-primary/90")
    case "secondary":
      return cn(BASE, SOLID, size === "xs" ? SOLID_ICON_XS : SOLID_ICON, text, HEIGHT_CLASS[size], icon ? cn(WIDTH_CLASS[size], "px-0") : PAD[size],
        "border border-input bg-white text-ink hover:bg-accent")
    case "ghost":
      return cn(BASE, SOLID, size === "xs" ? SOLID_ICON_XS : SOLID_ICON, text, HEIGHT_CLASS[size], icon ? cn(WIDTH_CLASS[size], "px-0") : PAD[size], "hover:bg-accent hover:text-accent-foreground")
    case "danger":
      return cn(BASE, SOLID, size === "xs" ? SOLID_ICON_XS : SOLID_ICON, text, HEIGHT_CLASS[size], icon ? cn(WIDTH_CLASS[size], "px-0") : PAD[size], "border border-input bg-white text-destructive hover:bg-destructive/10")
    case "bar":
      // The state looks (hover, .on, open, disabled) live in the .bar-btn rules of globals.css.
      return cn(BASE, "bar-btn rounded-control gap-1.5 text-xs cursor-pointer", HEIGHT_CLASS[size], MIN_WIDTH_CLASS[size], icon ? "px-0" : PAD_TIGHT[size], on && "on", tone === "danger" && "text-destructive")
    case "pill":
      return cn(BASE, "gap-1.5 rounded-full border border-border bg-white text-xs text-ink-soft hover:text-ink disabled:opacity-40", HEIGHT_CLASS[size], icon ? cn(WIDTH_CLASS[size], "px-0") : PAD_PILL[size])
    case "dashed":
      return cn(BASE, "gap-1.5 rounded-control border border-dashed border-ink-faint text-xs text-ink-soft hover:border-ink hover:bg-muted hover:text-ink disabled:opacity-40", HEIGHT_CLASS[size], PAD_PILL[size])
    case "link":
      // Text that acts: no frame, at least 24 px to hit, and a 44 px box under a finger.
      return cn("inline-flex min-h-6 items-center gap-1.5 rounded-sm underline-offset-2 hover:text-ink hover:underline focus-visible:underline disabled:no-underline disabled:opacity-50 pointer-coarse:min-h-(--h-touch)",
        size === "xs" || size === "sm" ? "text-xs" : "text-sm", tone === "danger" ? "text-destructive" : tone === "accent" ? "text-rust" : "text-ink", on && "text-ink")
  }
}

type LeadIcon = LucideIcon | null | undefined

function Button({
  className,
  variant = "primary",
  size = "md",
  icon = false,
  on = false,
  tone,
  asChild = false,
  loading = false,
  leading: Leading,
  trailing: Trailing,
  children,
  disabled,
  ...props
}: React.ComponentProps<"button"> &
  Look & {
    asChild?: boolean
    /** Work is under way: the button says so and cannot be pressed twice. */
    loading?: boolean
    /** An icon before / after the label, in the kit's size and stroke. */
    leading?: LeadIcon
    trailing?: LeadIcon
  }) {
  const Comp = asChild ? Slot.Root : "button"
  const px = ICON[ICON_FOR[size]]

  return (
    <Comp
      data-slot="button"
      data-kit="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, icon, on, tone }), className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {asChild ? children : (
        <>
          {loading ? <Loader2Icon className="animate-spin" size={px} strokeWidth={ICON_STROKE} aria-hidden /> : Leading && <Leading size={px} strokeWidth={ICON_STROKE} aria-hidden />}
          {children}
          {Trailing && <Trailing size={px} strokeWidth={ICON_STROKE} aria-hidden />}
        </>
      )}
    </Comp>
  )
}

export { Button }
