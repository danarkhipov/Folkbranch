// Comparing a secret someone typed with the one kept: in the same time whatever they typed, its length included.
import { createHash, timingSafeEqual } from 'node:crypto'

const digest = (s: string) => createHash('sha256').update(s).digest()
export const sameSecret = (given: string, expected: string) => timingSafeEqual(digest(given), digest(expected))
