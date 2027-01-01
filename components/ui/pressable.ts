import type { KeyboardEvent } from 'react'

/** For a thing placed by coordinates that cannot be a kit Button (a mark on a photo): a button to the keyboard and a screen reader too. */
export const pressable = (run: () => void, label: string) => ({
  role: 'button' as const,
  tabIndex: 0,
  'aria-label': label,
  onClick: run,
  onKeyDown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); run() } },
})
