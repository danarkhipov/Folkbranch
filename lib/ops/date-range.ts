// A new range of dates may not end before it starts (the one rule for markers, relationship lines and the like). Only an
// edit is checked; what older versions stored, and what an import brings, is read and kept as it is.
import { rangeProblem } from '../date-segments'
import { impossibleDay } from '../date-valid'
import { OpError } from './core'

/** Throws a 400 with the editors' own message key (English, like the other errors) when the end is before the start. A missing end is still going; a missing start is unknown. */
export function assertRange(from: string | undefined, to: string | undefined) {
  if (rangeProblem(from ?? '', to ?? '')) throw new OpError(400, 'The end is before the start')
}

/** The server's refusal of a day that is not on the calendar; the judgement is lib/date-valid.ts, as on the card. */
export function impossibleDate(date?: string | null): string | null {
  const s = (date ?? '').trim()
  return impossibleDay(s) === null ? null : `${s} is not a day on the calendar`
}
