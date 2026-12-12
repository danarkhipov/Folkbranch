"use client"

import * as React from "react"
import { Button } from "@/components/ui/button"
import { ACTIONS, actionHint, actionLabel, useMacKeys, type Action, type ActionSpec } from "@/components/ui/actions"
import { ICON, ICON_STROKE, type IconSize } from "@/lib/ui-tokens"

/** The icon of an action (actions.ts), at the kit's size and stroke: for a text button, a menu item, a row that leads with it. */
export function ActionIcon({ action, size = "md", className }: { action: Action; size?: IconSize | number; className?: string }) {
  const Icon = ACTIONS[action].icon
  return <Icon size={typeof size === "number" ? size : ICON[size]} strokeWidth={ICON_STROKE} className={className} aria-hidden data-action-icon={action} />
}

export type ActionButtonProps = Omit<React.ComponentProps<typeof Button>, "leading"> & {
  action: Action
  /** Draw the icon even for an action that is words by default (Save, Cancel), or hide it (false). */
  withIcon?: boolean
}

/**
 * A text button of an action from the registry: the action's icon leads, the words are the children (or the action's own name),
 * the tooltip carries the shortcut. `<ActionButton action="undo" />` reads "Undo" with Undo2 everywhere it appears.
 */
export const ActionButton = React.forwardRef<HTMLButtonElement, ActionButtonProps>(function ActionButton(
  { action, withIcon, children, title, variant = "bar", tone, ...props },
  ref,
) {
  const mac = useMacKeys()
  const spec: ActionSpec = ACTIONS[action]
  const show = withIcon ?? !spec.textOnly
  const name = typeof children === "string" ? children : actionLabel(action)
  return (
    <Button
      ref={ref}
      variant={variant}
      tone={tone ?? (spec.tone === "danger" ? "danger" : undefined)}
      leading={show ? spec.icon : undefined}
      title={title ?? (spec.keys ? actionHint(action, name, mac) : undefined)}
      data-action={action}
      {...props}
    >
      {children ?? actionLabel(action)}
    </Button>
  )
})
