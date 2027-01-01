"use client"

// The floating panel of the app: a card that stays open beside the chart or the map while the person works (History, Review, the
// chronicle, the assistant, a place on the map, a list of gaps). Not modal: nothing behind it is blocked, focus is not trapped.
//   <Panel label="History" onClose={close} variant="sheet" className="w-[26rem]">
//     <PanelHeader title="History" actions={<IconButton action="undo" />} onClose={close} />
//     <PanelBody>…</PanelBody>
//     <PanelFooter>…</PanelFooter>
//   </Panel>
// One header: a title (serif 18 px), an optional subtitle and leading icon, action slots, and the one CloseButton at the end.
// Escape inside the panel calls onClose, like its X. `variant="sheet"` is the left side sheet under the top bar (the `.side-sheet`
// the toast host and the layout checks know); `variant="card"` is a box the caller places (a popover-like card on the map).
import * as React from "react"
import { cn } from "@/lib/utils"
import { CloseButton } from "@/components/ui/icon-button"

const SHEET = "float side-sheet fixed left-3 top-[60px] bottom-3 z-10 flex max-w-[calc(var(--app-w)-24px)] flex-col"
const CARD = "float flex flex-col"

export type PanelProps = Omit<React.ComponentProps<"aside">, "aria-label"> & {
  /** The panel's name for a screen reader (usually its title). */
  label: string
  /** Escape inside the panel closes it the way its X does. */
  onClose?: () => void
  variant?: "sheet" | "card"
  /** The element: an `aside` (a panel beside the work) or a `div` with role=dialog (a card that belongs to a point on the map). */
  as?: "aside" | "dialog"
  /** A card opened by a press takes the keyboard, and gives it back where it was when it goes. Not for one a hover opens. */
  takeFocus?: boolean
}

const give = (ref: React.Ref<HTMLElement> | undefined, node: HTMLElement | null) => {
  if (typeof ref === "function") ref(node)
  else if (ref) (ref as React.RefObject<HTMLElement | null>).current = node
}

/** Moves the keyboard into the panel when it appears, and back when it leaves with the keyboard still inside (or nowhere). */
function useTakenFocus(on: boolean, ref: React.Ref<HTMLElement> | undefined) {
  const [el, setEl] = React.useState<HTMLElement | null>(null)
  React.useEffect(() => {
    if (!on || !el) return
    const from = document.activeElement as HTMLElement | null
    el.focus({ preventScroll: true })
    return () => {
      const now = document.activeElement
      if ((el.contains(now) || !now || now === document.body) && from?.isConnected) from.focus({ preventScroll: true })
    }
  }, [on, el])
  // The caller's ref gets the element in the same commit, as it would without this: a card is placed by measuring it.
  return React.useCallback((node: HTMLElement | null) => { setEl(node); give(ref, node) }, [ref])
}

export function Panel({ label, onClose, variant = "sheet", as = "aside", takeFocus = false, className, onKeyDown, children, ref, ...props }: PanelProps) {
  const taken = useTakenFocus(takeFocus, ref)
  const keys = (e: React.KeyboardEvent<HTMLElement>) => {
    onKeyDown?.(e)
    if (e.key === "Escape" && onClose && !e.defaultPrevented) { e.stopPropagation(); onClose() }
  }
  const cls = cn(variant === "sheet" ? SHEET : CARD, className)
  const shared = { "aria-label": label, "data-kit": "panel", "data-variant": variant, className: cls, onKeyDown: keys, ref: taken, ...(takeFocus ? { tabIndex: -1 } : {}) }
  if (as === "dialog") return <div role="dialog" {...shared} {...(props as React.ComponentProps<"div">)}>{children}</div>
  return <aside {...shared} {...props}>{children}</aside>
}

export type PanelHeaderProps = Omit<React.ComponentProps<"header">, "title"> & {
  title: React.ReactNode
  subtitle?: React.ReactNode
  /** A small icon before the title. */
  icon?: React.ReactNode
  /** Buttons between the title and the X (IconButton action=…, a Menu trigger). */
  actions?: React.ReactNode
  onClose?: () => void
  /** The X's name when "Close" needs context. */
  closeLabel?: string
  /** The heading level of the title. */
  level?: 2 | 3
  /** `bar`: one row with a line under it, for a panel that scrolls its own body (the assistant). */
  size?: "md" | "sm" | "bar"
}

export function PanelHeader({ title, subtitle, icon, actions, onClose, closeLabel, level = 3, size = "md", className, children, ...props }: PanelHeaderProps) {
  const H = level === 2 ? "h2" : "h3"
  return (
    <header data-kit="panel-header" className={cn("flex flex-none items-center gap-1", size === "md" ? "px-3 pt-3 pb-2" : size === "bar" ? "border-b border-border py-1 pl-3 pr-1" : "px-1", className)} {...props}>
      {icon && <span className="flex-none text-ink-soft" aria-hidden>{icon}</span>}
      <div className="min-w-0 flex-1">
        <H className={cn("font-serif font-medium", size === "sm" ? "truncate text-base text-ink" : "text-lg")}>{title}</H>
        {subtitle && <div className="text-xs text-ink-soft">{subtitle}</div>}
      </div>
      {children}
      {actions && <div className="flex flex-none items-center gap-0.5">{actions}</div>}
      {onClose && <CloseButton label={closeLabel} onClick={onClose} />}
    </header>
  )
}

export function PanelBody({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-kit="panel-body" className={cn("min-h-0 flex-1 overflow-auto px-3 pb-3", className)} {...props} />
}

export function PanelFooter({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-kit="panel-footer" className={cn("flex flex-none items-center justify-end gap-2 border-t border-border px-3 py-2", className)} {...props} />
}
