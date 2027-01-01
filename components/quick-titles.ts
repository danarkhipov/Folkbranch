// What the add-a-relative window is about, worked out from how it was opened: said by the window, and by its frame before
// the window is here (window-frames.tsx).
import type { Family } from '@/lib/kinship'
import type { QuickType } from '@/lib/client'
import type { Person } from '@/lib/types'

export type Relative = 'father' | 'mother' | 'son' | 'daughter' | 'spouse'
export const QUICK_TITLE: Record<Relative, string> = { father: 'Add father', mother: 'Add mother', son: 'Add son', daughter: 'Add daughter', spouse: 'Add spouse' }
export const QUICK_CHOICES: Partial<Record<QuickType, [Relative, string][]>> = {
  parent: [['father', 'Father'], ['mother', 'Mother']],
  father: [['father', 'Father'], ['mother', 'Mother']],
  mother: [['mother', 'Mother'], ['father', 'Father']],
  child: [['son', 'Son'], ['daughter', 'Daughter']],
  son: [['son', 'Son'], ['daughter', 'Daughter']],
  daughter: [['daughter', 'Daughter'], ['son', 'Son']],
}

/** The relative offered first: the one picked, or the parent still missing, or the first of the choices. */
export function quickRelative(type: QuickType | null | undefined, to: string | null | undefined, byId: Map<string, Person>, family: Family, picked: Relative | null = null): Relative | null {
  const target = to ? byId.get(to) : undefined
  const missingMother = type === 'parent' && target && (family.birthParents.get(target.id) ?? []).some((p) => byId.get(p)?.sex === 'M')
  return picked ?? (missingMother ? 'mother' : (type && QUICK_CHOICES[type]?.[0][0]) ?? (type === 'spouse' ? 'spouse' : null))
}
