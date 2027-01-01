// Which tabs a person's card has and which one it opens on. Read by the card and by the frame that stands for it while its
// file comes (window-frames.tsx): both draw the same line of tabs, so the tabs do not move when the card takes over.
import { may } from '@/lib/access/policy'
import type { Graph, Me, PageMeta, Person } from '@/lib/types'

export type CardTab = 'details' | 'pages' | 'family' | 'photos' | 'stories' | 'genogram' | 'history'

/** Tab and the key of its words. */
export function cardTabs(person: Person, graph: Graph, me: Me, canEdit: boolean): [CardTab, string][] {
  const markers = canEdit || !!person.markers?.length || !!graph.ties?.some((x) => x.aId === person.id || x.bId === person.id)
  return [
    ['details', 'Details_info'], ['pages', 'Biography'], ['family', 'Family'], ['photos', 'Photos_short'], ['stories', 'Stories'],
    ...(markers ? [['genogram', 'Genogram'] as [CardTab, string]] : []),
    ...(may(me, 'history.read') ? [['history', 'Change history'] as [CardTab, string]] : []),
  ]
}

/**
 * The tab a card opens on: the biography when there is one, else what is known about the person. The graph says who has a
 * biography, so it is known before the first frame and the choice never changes under the reader. `pages`: this person's
 * list when it has been read already, which is fresher than the graph.
 */
export function homeTab(person: Person, graph: Graph, canEdit: boolean, pages?: PageMeta[]): CardTab {
  const written = pages ? pages.length > 0 : graph.withPages?.includes(person.id) ?? true
  if (written) return 'pages'
  return !canEdit ? 'family' : person.birthDate || person.deathDate ? 'details' : 'pages'
}
