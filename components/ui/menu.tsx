"use client"

// The one menu of the app: a list of actions that opens from a button (Menu, Radix DropdownMenu) or from a right click or a long
// press (ContextMenu, Radix ContextMenu). Ported from shadcn/ui's dropdown-menu and context-menu (registry new-york-v4), restyled
// with the kit's tokens: the surface of a popover (radius --r-lg, --sh-pop), items 36 px tall (44 under a finger), the action's
// icon from the registry (actions.ts) in front, a shortcut at the end, the single focus ring drawn inside the list.
// Radix gives the keyboard model: arrows, Home/End, typeahead, Escape returns focus to the trigger, outside click closes.
import { ListHeader } from "./list-header"
import * as React from "react"
import { Check, ChevronRight, type LucideIcon } from "lucide-react"
import { ContextMenu as ContextPrimitive, DropdownMenu as MenuPrimitive } from "radix-ui"
import { cn } from "@/lib/utils"
import { ACTIONS, actionLabel, type Action } from "@/components/ui/actions"
import { ICON, ICON_STROKE } from "@/lib/ui-tokens"
import { Kbd } from "@/components/ui/kbd"
import { FloatScope, useFloat, useFloatId, useOpenState } from "@/components/ui/float"
import { type Float } from "@/lib/floats"

const SURFACE =
  "z-50 min-w-[12rem] max-w-[min(20rem,calc(100vw-1rem))] overflow-x-hidden overflow-y-auto rounded-surface border border-border bg-popover p-1 text-sm text-popover-foreground shadow-pop outline-none " +
  "data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:duration-100"
const ITEM =
  "relative flex min-h-(--menu-row) w-full cursor-pointer select-none items-center gap-2 rounded-control px-2 py-1.5 text-left text-ink outline-none " +
  "focus-visible:outline-offset-[-2px] data-[highlighted]:bg-muted data-[disabled]:pointer-events-none data-[disabled]:opacity-45 " +
  "data-[tone=danger]:text-destructive pointer-coarse:min-h-(--h-touch) [&>svg]:flex-none [&>svg:not([data-tone])]:text-ink-soft data-[tone=danger]:[&>svg]:text-destructive"

type ItemOwn = {
  /** What it does: the icon (and, without children, the words) come from the registry. */
  action?: Action
  /** An icon that is no action of the registry (an object: a person, a page). */
  icon?: LucideIcon
  /** A destructive item (delete): red. Defaults from the action. */
  tone?: "danger"
  /** A shortcut shown at the end ("mod+Z"). */
  keys?: string
  /** A shortcut written out as it is typed (a literal, for keys the registry does not know: "F2", "⌥⇧↑"). */
  hint?: string
}

function ItemInside({ action, icon, keys, hint, children }: ItemOwn & { children?: React.ReactNode }) {
  const Icon = icon ?? (action ? ACTIONS[action].icon : null)
  return (
    <>
      {Icon && <Icon size={ICON.md} strokeWidth={ICON_STROKE} aria-hidden data-action-icon={action} />}
      <span className="min-w-0 flex-1 break-anywhere">{children ?? (action ? actionLabel(action) : null)}</span>
      {keys && <MenuShortcut keys={keys} />}
      {hint && !keys && <MenuShortcut className="max-sm:hidden">{hint}</MenuShortcut>}
    </>
  )
}
const toneOf = (action: Action | undefined, tone: "danger" | undefined) => tone ?? (action && "tone" in ACTIONS[action] && ACTIONS[action].tone === "danger" ? "danger" : undefined)

// ---------------------------------------------------------------- dropdown menu
const OwnMenu = React.createContext<{ node: Float; toggle: () => void } | null>(null)

/** Not modal unless asked: a modal menu eats the press that closes it, so the next button would need a second press. */
function Menu({ open: held, defaultOpen, onOpenChange, modal = false, ...props }: React.ComponentProps<typeof MenuPrimitive.Root>) {
  const [open, setOpen] = useOpenState(held, defaultOpen, onOpenChange)
  const node = useFloat(open, () => setOpen(false))
  return <OwnMenu.Provider value={{ node, toggle: () => setOpen(!open) }}><FloatScope node={node}><MenuPrimitive.Root open={open} onOpenChange={setOpen} modal={modal} {...props} /></FloatScope></OwnMenu.Provider>
}
function MenuTrigger(props: React.ComponentProps<typeof MenuPrimitive.Trigger>) {
  const menu = React.useContext(OwnMenu)
  const defer = React.useRef(false)
  // A bottom sheet can cover its own trigger. Open on click so lifting a finger cannot pick an item.
  return <MenuPrimitive.Trigger data-float={useFloatId()} {...props}
    onPointerDown={(e) => {
      props.onPointerDown?.(e)
      defer.current = !e.defaultPrevented && e.button === 0 && !e.ctrlKey && (e.pointerType === 'touch' || matchMedia('(pointer: coarse)').matches)
      if (defer.current) e.preventDefault()
    }}
    onClick={(e) => {
      props.onClick?.(e)
      if (defer.current && e.detail > 0 && !e.defaultPrevented) menu?.toggle()
      defer.current = false
    }}
  />
}
const MenuGroup = MenuPrimitive.Group
const MenuRadioGroup = MenuPrimitive.RadioGroup

function MenuContent({ anchored = false, children, className, sideOffset = 4, align = "end", onCloseAutoFocus, ...props }: React.ComponentProps<typeof MenuPrimitive.Content> & { /** Keep short action menus next to their trigger on touch screens. */ anchored?: boolean }) {
  const node = React.useContext(OwnMenu)?.node
  return (
    <MenuPrimitive.Portal>
      <MenuPrimitive.Content data-list-sheet={anchored ? undefined : ''} data-kit="menu" data-float={node?.id} onCloseAutoFocus={(e) => { if (node?.dismissed) e.preventDefault(); else onCloseAutoFocus?.(e) }} sideOffset={sideOffset} align={align} collisionPadding={8} className={cn(SURFACE, "max-h-(--radix-dropdown-menu-content-available-height)", className)} {...props}>
        {!anchored && <ListHeader title={props['aria-label'] ?? actionLabel('more')} close={() => node?.close()} />}
        {children}
      </MenuPrimitive.Content>
    </MenuPrimitive.Portal>
  )
}

function MenuItem({ className, action, icon, tone, keys, children, ...props }: React.ComponentProps<typeof MenuPrimitive.Item> & ItemOwn) {
  return (
    <MenuPrimitive.Item data-kit="menu-item" data-action={action} data-tone={toneOf(action, tone)} className={cn(ITEM, className)} {...props}>
      <ItemInside action={action} icon={icon} keys={keys}>{children}</ItemInside>
    </MenuPrimitive.Item>
  )
}

/**
 * A row that looks like a menu item but is a plain button: for the lists INSIDE a popover that is not a menu (a menu with more than
 * one view, a folded path, a "move to" list with a search), where Radix's DropdownMenu would take away the typing and the views.
 * Same look as MenuItem (36 px, 44 under a finger, the action's icon in front); hover and keyboard focus fill it.
 */
const MenuRow = React.forwardRef<HTMLButtonElement, React.ComponentProps<"button"> & ItemOwn>(function MenuRow(
  { className, action, icon, tone, keys, hint, type = "button", children, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      data-kit="menu-item"
      data-action={action}
      data-tone={toneOf(action, tone)}
      className={cn(ITEM, "text-start hover:bg-muted focus-visible:bg-muted disabled:pointer-events-none disabled:opacity-45", className)}
      {...props}
    >
      <ItemInside action={action} icon={icon} keys={keys} hint={hint}>{children}</ItemInside>
    </button>
  )
})

function MenuCheckboxItem({ className, children, ...props }: React.ComponentProps<typeof MenuPrimitive.CheckboxItem>) {
  return (
    <MenuPrimitive.CheckboxItem data-kit="menu-item" className={cn(ITEM, "pl-8", className)} {...props}>
      <span className="absolute left-2 grid size-4 place-items-center"><MenuPrimitive.ItemIndicator><Check size={ICON.sm} strokeWidth={ICON_STROKE} aria-hidden /></MenuPrimitive.ItemIndicator></span>
      {children}
    </MenuPrimitive.CheckboxItem>
  )
}

function MenuRadioItem({ className, children, ...props }: React.ComponentProps<typeof MenuPrimitive.RadioItem>) {
  return (
    <MenuPrimitive.RadioItem data-kit="menu-item" className={cn(ITEM, "pl-8", className)} {...props}>
      <span className="absolute left-2 grid size-4 place-items-center"><MenuPrimitive.ItemIndicator><Check size={ICON.sm} strokeWidth={ICON_STROKE} aria-hidden /></MenuPrimitive.ItemIndicator></span>
      {children}
    </MenuPrimitive.RadioItem>
  )
}

function MenuLabel({ className, ...props }: React.ComponentProps<typeof MenuPrimitive.Label>) {
  return <MenuPrimitive.Label className={cn("px-2 pb-1 pt-1.5 text-xs font-medium text-ink-soft", className)} {...props} />
}

function MenuSeparator({ className, ...props }: React.ComponentProps<typeof MenuPrimitive.Separator>) {
  return <MenuPrimitive.Separator className={cn("-mx-1 my-1 h-px bg-border", className)} {...props} />
}

/** A shortcut at the end of an item, as the keyboard writes it. */
function MenuShortcut({ className, ...props }: React.ComponentProps<typeof Kbd>) {
  return <Kbd className={cn("ml-auto bg-transparent text-ink-faint", className)} {...props} />
}

function MenuSub(props: React.ComponentProps<typeof MenuPrimitive.Sub>) { return <MenuPrimitive.Sub {...props} /> }
function MenuSubTrigger({ className, action, icon, children, ...props }: React.ComponentProps<typeof MenuPrimitive.SubTrigger> & ItemOwn) {
  return (
    <MenuPrimitive.SubTrigger data-kit="menu-item" className={cn(ITEM, "data-[state=open]:bg-muted", className)} {...props}>
      <ItemInside action={action} icon={icon}>{children}</ItemInside>
      <ChevronRight size={ICON.sm} strokeWidth={ICON_STROKE} aria-hidden />
    </MenuPrimitive.SubTrigger>
  )
}
function MenuSubContent({ className, ...props }: React.ComponentProps<typeof MenuPrimitive.SubContent>) {
  return <MenuPrimitive.Portal><MenuPrimitive.SubContent data-kit="menu" collisionPadding={8} className={cn(SURFACE, className)} {...props} /></MenuPrimitive.Portal>
}

// ---------------------------------------------------------------- context menu (right click, long press)
const ContextMenu = ContextPrimitive.Root
const ContextMenuTrigger = ContextPrimitive.Trigger

function ContextMenuContent({ className, ...props }: React.ComponentProps<typeof ContextPrimitive.Content>) {
  return (
    <ContextPrimitive.Portal>
      <ContextPrimitive.Content data-kit="menu" collisionPadding={8} className={cn(SURFACE, "max-h-(--radix-context-menu-content-available-height)", className)} {...props} />
    </ContextPrimitive.Portal>
  )
}

function ContextMenuItem({ className, action, icon, tone, keys, children, ...props }: React.ComponentProps<typeof ContextPrimitive.Item> & ItemOwn) {
  return (
    <ContextPrimitive.Item data-kit="menu-item" data-action={action} data-tone={toneOf(action, tone)} className={cn(ITEM, className)} {...props}>
      <ItemInside action={action} icon={icon} keys={keys}>{children}</ItemInside>
    </ContextPrimitive.Item>
  )
}

function ContextMenuSeparator({ className, ...props }: React.ComponentProps<typeof ContextPrimitive.Separator>) {
  return <ContextPrimitive.Separator className={cn("-mx-1 my-1 h-px bg-border", className)} {...props} />
}

export {
  Menu, MenuTrigger, MenuContent, MenuItem, MenuRow, MenuCheckboxItem, MenuRadioGroup, MenuRadioItem, MenuGroup, MenuLabel, MenuSeparator, MenuShortcut,
  MenuSub, MenuSubTrigger, MenuSubContent,
  ContextMenu, ContextMenuTrigger, ContextMenuContent, ContextMenuItem, ContextMenuSeparator,
}
