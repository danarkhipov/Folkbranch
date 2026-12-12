import * as React from "react"
import { X } from "lucide-react"
import { cn } from "@/lib/utils"
import { ICON, ICON_STROKE } from "@/lib/ui-tokens"

/**
 * The one chip: a short round label. Three jobs, one look:
 *  - a status or tag (no `onClick`, no `selected`): a `span` in a tone;
 *  - a choice to press (`onClick`, `selected` for the chosen one): a `button`, ink when chosen; a group of them is a row of options;
 *  - removable (`onRemove`): a label with a small X, for a tag the person can take off.
 * Tones are the app's status colours: neutral, accent (rust), success, warning, danger, info.
 */
export type ChipTone = "neutral" | "accent" | "success" | "warning" | "danger" | "info"
export type ChipSize = "sm" | "md"

const TONE: Record<ChipTone, string> = {
  neutral: "bg-muted text-ink-soft",
  accent: "bg-[#f4ede0] text-rust",
  success: "bg-[#edf3ea] text-[#3d683a]",
  warning: "bg-[#f8eedc] text-[#8a5412]",
  danger: "bg-destructive/10 text-destructive",
  info: "bg-[#e8eef0] text-[#3f6169]",
}
const SIZE: Record<ChipSize, string> = { sm: "min-h-6 px-2 py-0.5 text-xs", md: "min-h-8 px-2.5 py-1 text-xs" }
const SHAPE = "inline-flex min-w-0 max-w-full flex-none items-center gap-1.5 rounded-full"

export type ChipProps = Omit<React.ComponentProps<"span">, "onClick"> & {
  tone?: ChipTone
  size?: ChipSize
  /** Makes it a button. */
  onClick?: React.MouseEventHandler<HTMLButtonElement>
  /** A chosen option (sets aria-pressed). */
  selected?: boolean
  /** An icon in front of the label. */
  leading?: React.ReactNode
  /** Shows an X that takes the chip off; the label of that X. */
  onRemove?: () => void
  removeLabel?: string
  disabled?: boolean
}

export function Chip({ tone = "neutral", size, onClick, selected, leading, onRemove, removeLabel, disabled, className, children, ...rest }: ChipProps) {
  if (onClick || selected !== undefined) {
    return (
      <button
        type="button"
        data-kit="chip"
        aria-pressed={selected}
        disabled={disabled}
        onClick={onClick}
        className={cn(
          SHAPE, "border text-left transition-colors disabled:cursor-not-allowed disabled:opacity-45 pointer-coarse:min-h-(--h-touch) pointer-coarse:px-3.5",
          SIZE[size ?? "md"],
          selected ? "border-ink bg-ink text-white hover:bg-ink" : "border-border bg-white text-ink hover:bg-muted",
          className,
        )}
        {...(rest as React.ComponentProps<"button">)}
      >
        {leading}{children}
      </button>
    )
  }
  return (
    <span data-kit="chip" className={cn(SHAPE, TONE[tone], SIZE[size ?? "sm"], className)} {...rest}>
      {leading}{children}
      {onRemove && (
        <button type="button" aria-label={removeLabel ?? "Remove"} onClick={onRemove} className="-me-1 grid size-4 place-items-center rounded-full hover:bg-black/10 pointer-coarse:-my-3 pointer-coarse:-ms-3 pointer-coarse:size-11">
          <X size={ICON.sm - 2} strokeWidth={ICON_STROKE} aria-hidden />
        </button>
      )}
    </span>
  )
}
