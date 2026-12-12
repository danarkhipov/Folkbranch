// The action registry: ONE icon, ONE name and ONE look per thing a person can do, for every button of the app. A button that
// does the same thing draws the same icon everywhere (the owner's rule: "if a button does the same thing, it has the same icon").
// Use it through the kit: <IconButton action="undo" />, <ActionButton action="delete">…</ActionButton>, <ActionIcon action="add" />,
// <CloseButton />, <MenuItem action="print">…</MenuItem>. An explicit `label` only adds context ("Close the legend").
// ESLint keeps the icons of these actions out of feature code (eslint.config.mjs, REGISTRY_ICONS): import the action, not the icon.
// scripts/ui-reuse-audit.mjs reads the `name: { icon: X` lines below; keep one action per line.
//
// Decisions (docs/UI-KIT.md, "Actions and surfaces"):
//  - X takes something off the screen or out of a list and destroys nothing: close (a dialog, panel, popover, notice), remove
//    (a token from a field, a person from a list), clear (a field's value), stop (a mode). Trash2 destroys: delete (a person, a
//    story, a photo, a relationship), and says so in its label. Ban revokes a way in (a share link, an invitation, a key).
//  - Undo2 / Redo2 take back and bring back the last change (the toast's Undo, Ctrl+Z, a history row); History opens the list of
//    changes; RotateCcw restores an older state or a default (roll the archive back to a point, reset a setting).
//  - ArrowLeft goes back to where one came from (a settings page, a menu's first view); ChevronLeft / ChevronRight step through a
//    sequence (previous / next photo, event, page). A chevron that points down or right beside a heading only folds.
//  - Ellipsis is "more actions"; Pencil edits; Plus adds; Check confirms; Copy copies (Check is its "copied" state, not an action).
import {
  ArrowLeft, ArrowRight, ArrowUpDown, Ban, Check, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, CircleHelp, Copy, Download, Ellipsis, Expand, Eye, EyeOff,
  GripVertical, History, Info, Link2, ListFilter, Lock, Maximize2, Minimize2, Pencil, Plus, Printer, Redo2, RefreshCw, RotateCcw,
  Save, Scan, Search, Settings, Share2, Trash2, TriangleAlert, Undo2, Unlink, Upload, X, ZoomIn, ZoomOut, type LucideIcon,
} from 'lucide-react'
import { useSyncExternalStore } from 'react'
import { translate } from '@/lib/i18n'
import { pageLang } from '@/lib/languages'

export type ActionTone = 'quiet' | 'danger' | 'accent'
export type ActionSpec = {
  /** The Lucide icon of the action, the same everywhere. */
  icon: LucideIcon
  /** The default name (the English phrase, a key of locales/*.json): the accessible name and the tooltip. */
  label: string
  /** How an IconButton of the action looks at rest: delete is red on hover. */
  tone?: ActionTone
  /** The keyboard shortcut, shown in the tooltip ("mod" is ⌘ on a Mac, Ctrl elsewhere). */
  keys?: string
  /** A text button of this action shows no icon (Cancel, Save, Confirm are words). */
  textOnly?: boolean
}

export const ACTIONS = {
  close: { icon: X, label: 'Close' },
  dismiss: { icon: X, label: 'Dismiss' },
  remove: { icon: X, label: 'Remove' },
  clear: { icon: X, label: 'Clear' },
  stop: { icon: X, label: 'Stop' },
  delete: { icon: Trash2, label: 'Delete', tone: 'danger' },
  revoke: { icon: Ban, label: 'Revoke', tone: 'danger' },
  back: { icon: ArrowLeft, label: 'Back' },
  forward: { icon: ArrowRight, label: 'Forward' },
  previous: { icon: ChevronLeft, label: 'Previous' },
  next: { icon: ChevronRight, label: 'Next' },
  undo: { icon: Undo2, label: 'Undo', keys: 'mod+Z' },
  redo: { icon: Redo2, label: 'Redo', keys: 'mod+shift+Z' },
  history: { icon: History, label: 'History' },
  restore: { icon: RotateCcw, label: 'Restore' },
  edit: { icon: Pencil, label: 'Edit' },
  add: { icon: Plus, label: 'Add' },
  search: { icon: Search, label: 'Search' },
  settings: { icon: Settings, label: 'Settings' },
  filter: { icon: ListFilter, label: 'Filter' },
  sort: { icon: ArrowUpDown, label: 'Sort' },
  more: { icon: Ellipsis, label: 'More' },
  expand: { icon: Maximize2, label: 'Expand' },
  collapse: { icon: Minimize2, label: 'Collapse' },
  fullscreen: { icon: Expand, label: 'Full screen' },
  copy: { icon: Copy, label: 'Copy' },
  download: { icon: Download, label: 'Download' },
  upload: { icon: Upload, label: 'Upload' },
  print: { icon: Printer, label: 'Print' },
  share: { icon: Share2, label: 'Share' },
  link: { icon: Link2, label: 'Link' },
  unlink: { icon: Unlink, label: 'Unlink' },
  show: { icon: Eye, label: 'Show' },
  hide: { icon: EyeOff, label: 'Hide' },
  lock: { icon: Lock, label: 'Lock' },
  retry: { icon: RefreshCw, label: 'Try again' },
  save: { icon: Save, label: 'Save', textOnly: true },
  cancel: { icon: X, label: 'Cancel', textOnly: true },
  confirm: { icon: Check, label: 'Done', textOnly: true },
  info: { icon: Info, label: 'Details' },
  help: { icon: CircleHelp, label: 'Help' },
  warning: { icon: TriangleAlert, label: 'Warning' },
  error: { icon: CircleAlert, label: 'Error' },
  success: { icon: CircleCheck, label: 'Done' },
  drag: { icon: GripVertical, label: 'Drag to move' },
  zoomIn: { icon: ZoomIn, label: 'Zoom in' },
  zoomOut: { icon: ZoomOut, label: 'Zoom out' },
  fit: { icon: Scan, label: 'Fit to screen' },
} as const satisfies Record<string, ActionSpec>

export type Action = keyof typeof ACTIONS
export const ACTION_NAMES = Object.keys(ACTIONS) as Action[]

const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)
const never = () => () => {}
/** Whether this is a Mac keyboard, the same on the server and in the first render (Ctrl), so the page hydrates without a mismatch. */
export const useMacKeys = () => useSyncExternalStore(never, isMac, () => false)
/** "mod+shift+Z" as the person's keyboard writes it: ⌘⇧Z on a Mac, Ctrl+Shift+Z elsewhere. */
export function keysLabel(keys: string, mac = isMac()): string {
  const parts = keys.split('+').map((k) => k === 'mod' ? (mac ? '⌘' : 'Ctrl') : k === 'shift' ? (mac ? '⇧' : 'Shift') : k === 'alt' ? (mac ? '⌥' : 'Alt') : k)
  return mac ? parts.join('') : parts.join('+')
}

/**
 * The action's own name in the page's language; works on the sign-in screens too, where there is no app context yet. The names are
 * literal phrases in ACTIONS above, which the i18n check finds there; this one lookup is in scripts/i18n-nonliteral-baseline.json.
 */
export function actionLabel(action: Action): string {
  const key = ACTIONS[action].label
  return typeof document === 'undefined' ? key : translate(pageLang(), key)
}
/** The tooltip of a control: its name and, when the action has one, its shortcut ("Undo · ⌘Z"). */
export function actionHint(action: Action, label?: string, mac?: boolean): string {
  const spec: ActionSpec = ACTIONS[action]
  const name = label ?? actionLabel(action)
  return spec.keys ? `${name} · ${keysLabel(spec.keys, mac)}` : name
}
