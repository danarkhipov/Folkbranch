import { expect, it } from 'vitest'
import { GU } from '../lib/kinship/gu'

it('uses the known family branch for Gujarati relatives', () => {
  expect(GU.blood(2, 1, 'M', false, 'maternal')).toBe('મામા')
  expect(GU.blood(2, 1, 'M', false, 'paternal')).toBe('કાકા/મોટા પપ્પા')
  expect(GU.blood(2, 0, 'F', false)).toBe('દાદી/નાની')
  expect(GU.blood(1, 2, 'F', false, undefined, ['M', 'M', 'F', 'F'])).toBe('ભાણેજી')
})
