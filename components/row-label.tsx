import { Check } from 'lucide-react'

/**
 * The words of a chart button. A bar shows icons alone, so the words stay hidden there; the menu that holds the bar on a
 * narrow screen (globals.css, .mobile-actions) shows them, one row for each, with a check where the setting is on.
 */
export function RowLabel({ children, on }: { children: React.ReactNode; on?: boolean }) {
  return <><span className="row-label">{children}</span>{on && <Check size={15} className="row-check" aria-hidden="true" />}</>
}
