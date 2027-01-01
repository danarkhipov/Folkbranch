'use client'
// The small pieces the window's settings are built of.
import { useSyncExternalStore, type ReactNode } from 'react'

/** Settings beside the preview where there is width for both; under it on a narrow or upright screen. */
const BESIDE = '(min-width: 900px), (min-width: 640px) and (orientation: landscape)'
export const useBeside = () => useSyncExternalStore(
  (changed) => { const m = matchMedia(BESIDE); m.addEventListener('change', changed); return () => m.removeEventListener('change', changed) },
  () => matchMedia(BESIDE).matches,
  () => true,
)

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-1.5">
      <h3 className="text-xs font-medium text-ink-soft">{title}</h3>
      {children}
    </section>
  )
}

/** A setting on one line: its short name, then the control. */
export function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="min-w-20 max-w-[40%] flex-none text-xs leading-tight break-anywhere text-ink-soft" aria-hidden>{label}</span>
      <div className="flex min-w-0 flex-1 items-center gap-1.5">{children}</div>
    </div>
  )
}

export const swatch = (background: string) => <span aria-hidden className="size-4 rounded-full border border-ink/25" style={{ background }} />
