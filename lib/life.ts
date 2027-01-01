// Whether someone is living. One answer for new cards, imports and their previews, and what the screens say. Pure.
// Who a reader may not see is a different question: `isPrivate`, by the stored flag, applied by lib/ops/privacy.ts.
/** Whom a reader may not see: the living, and anyone marked private. */
export const isPrivate = (p: { living: boolean; keepPrivate?: boolean | null }) => p.living || !!p.keepPrivate

/** Born longer ago than this, a person with no death written is not taken for living. */
export const PRESUMED_DEAD_AGE = 110

/** A written death wins over the "living" switch. */
export const isLiving = (p: { living: boolean; deathDate?: string | null }) => p.living && !p.deathDate

/** Whether a new card counts as living until someone says otherwise. `dead`: the source says so without a date. */
export function presumedLiving(bornYear: number | null | undefined, death: { date?: string | null; year?: number | null; dead?: boolean } = {}, now = new Date().getFullYear()) {
  if (death.dead || death.date || death.year) return false
  return !(bornYear && bornYear < now - PRESUMED_DEAD_AGE)
}
