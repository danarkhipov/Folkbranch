// What the card of two people and its sections share. Split from link-panel.tsx.
import { personName, type Certainty, type ParentKind, type Person, type Union } from '@/lib/types'

/** A name as the card says it: whole, or the given name when it tells the two apart. */
export const nameOf = (p: Person | undefined, t: (key: string) => string) => (p && !p.hidden ? personName(p) || t('Untitled') : t('Hidden_neuter'))
export const shortName = (p: Person | undefined, o: Person | undefined, t: (key: string) => string) => (p && !p.hidden ? (p.givenName && p.givenName !== o?.givenName ? p.givenName : personName(p)) || t('Untitled') : t('Hidden_neuter'))

export type GuessedLink = 'parent' | 'child' | 'spouse'

/** Whether the people are tied by one link of the tree, and which: what the card says is already there. */
export type Direct = { type: 'spouse'; union: Union } | { type: 'parent'; parent: string; child: string; kind: ParentKind; certainty: Certainty } | null
