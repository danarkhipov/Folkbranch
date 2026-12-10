// The numbers of the UI kit, in one place for code that needs them as numbers (icon sizes, the stroke). The same scales are
// CSS variables in app/globals.css (--h-*, --r-*, --icon-*, --sh-*, --z-*); keep the two in step.

/** Icon sizes in pixels, one per job: inline with small text, in a button, in a bar, in an empty state. */
export const ICON = { sm: 14, md: 16, lg: 20, xl: 24 } as const
export type IconSize = keyof typeof ICON
/** Every icon is drawn with this stroke; no icon sets its own. */
export const ICON_STROKE = 2

/** Control heights in pixels (on a coarse pointer all of them but lg grow to 44; see globals.css). */
export const HEIGHT = { xs: 28, sm: 32, md: 36, lg: 44 } as const
export type ControlSize = keyof typeof HEIGHT

/** The icon that goes with a control of this size. */
export const ICON_FOR: Record<ControlSize, IconSize> = { xs: 'sm', sm: 'md', md: 'md', lg: 'lg' }

/** Stacking, lowest first (CSS: --z-*). */
export const Z = { canvas: 0, bar: 10, panel: 20, dialog: 40, pop: 50, toast: 60, hint: 70 } as const
