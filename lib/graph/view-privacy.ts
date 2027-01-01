import { isPrivate } from '../life'
import type { Person } from '../types'

export const hiddenInView = (person: Person, hideLiving: boolean) => person.hidden || (hideLiving && isPrivate(person))
