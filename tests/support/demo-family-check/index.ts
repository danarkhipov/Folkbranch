// Checks the demo family's tables (lib/demo-data/demo-family.ts): see model.ts for how dates are compared.
// Run by tests/demo-family.test.ts and scripts/check-demo-family.ts.
import type { DemoFamilyData } from '../../../lib/demo-data/demo-family-types'
import { adoptionAge, consanguinity, factAge, factInLife, factOrder, lateChildbirth, militaryNote, selfRelation, siblingSpacing, spouseGap } from './family'
import { deathAfterBirth, fatherDeath, maxAge, motherDeath, parentAge, parents, reachable } from './life'
import { DEFAULT_NOW, LANGS, context, type CheckOptions, type LangRule, type Problem, type Rule, type Summary } from './model'
import { duplicates, enMaleSurname, enNoPatronymic, enSurnames, namesRequired, parity, ruEndings, ruPatronymic } from './names'
import { photoAlive, photoId, photoPeople, photoYear } from './photos'
import { dates, factKind, factPlace, keyUnique, placeParent, placeRegion, topCountryName, unknownKeys } from './shape'
import { childAfterMarriage, overlapping, unionAge, unionBeforeDeath, unionEndDeath, unionEndOrder, unionUndated } from './unions'

// ---- The run -----------------------------------------------------------------------------------

const GENERIC: Rule[] = [
  keyUnique, unknownKeys, dates, factKind, factPlace,
  placeParent, placeRegion, parents, reachable, parity,
  parentAge, fatherDeath, deathAfterBirth, maxAge, unionAge, unionBeforeDeath, overlapping, childAfterMarriage, unionUndated,
  factInLife, factAge, factOrder,
  consanguinity, siblingSpacing, spouseGap, selfRelation, adoptionAge, lateChildbirth,
  motherDeath, unionEndOrder, unionEndDeath, photoYear, photoId, photoPeople, photoAlive,
]
const BY_LANG: LangRule[] = [namesRequired, duplicates, militaryNote, topCountryName, enSurnames, enMaleSurname, enNoPatronymic, ruEndings, ruPatronymic]
/** Every problem in the family: the language-neutral checks once, the language ones for each of English and Russian. */
export function checkFamily(data: DemoFamilyData, opts: CheckOptions = {}): Problem[] {
  const c = context(data, opts.now ?? DEFAULT_NOW)
  const out: Problem[] = GENERIC.flatMap((rule) => rule(c))
  for (const lang of LANGS) out.push(...BY_LANG.flatMap((rule) => rule(c, lang)))
  return out
}
/** Counts per rule and per severity. */
export function summarize(problems: Problem[]): Summary {
  const summary: Summary = { errors: 0, warnings: 0, byRule: {} }
  for (const p of problems) {
    const row = summary.byRule[p.rule] ?? { errors: 0, warnings: 0 }
    if (p.severity === 'error') {
      row.errors++
      summary.errors++
    } else {
      row.warnings++
      summary.warnings++
    }
    summary.byRule[p.rule] = row
  }
  return summary
}
