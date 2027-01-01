'use client'
// What looks impossible about a link a person is about to make is said before it is made; they may go on. The judgement
// is lib/relation-rules.ts, the same one that refuses an agent.
import { useApp } from '@/lib/client'
import { personName, yearOf } from '@/lib/types'
import { problemsOfNew, type LinkProblem, type NewLink } from '@/lib/relation-rules'

/** Someone about to be added, who has no card yet. */
export interface Added { id: string; name: string; sex?: string; birthDate?: string }

/** A problem in words, for the person reading. */
export function useProblemWords() {
  const { t, byId } = useApp()
  return (p: LinkProblem, added?: Added) => {
    const name = (id: string) => {
      if (id === added?.id) return added.name
      const person = byId.get(id)
      return person && !person.hidden ? personName(person) || t('Untitled') : t('Hidden_neuter')
    }
    const fill = (text: string, values: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (all, key) => String(values[key] ?? all))
    switch (p.code) {
      case 'young-parent': return fill(t('A parent is at least 12 years older than a child, but {parent} was born in {a} and {child} in {b}.'), { parent: name(p.parentId), a: p.parentBorn, child: name(p.childId), b: p.childBorn })
      case 'third-parent': return fill(t('{child} would have three birth parents.'), { child: name(p.childId) })
      case 'second-parent': return fill(p.sex === 'M' ? t('{child} already has a birth father: {name}.') : t('{child} already has a birth mother: {name}.'), { child: name(p.childId), name: name(p.otherId) })
      case 'parent-is-spouse': return fill(t('{a} and {b} would be both a couple and parent and child.'), { a: name(p.parentId), b: name(p.childId) })
      case 'parent-child-union': return fill(t('{a} and {b} would be both a couple and parent and child.'), { a: name(p.aId), b: name(p.bId) })
      case 'sibling-union': return fill(t('{a} and {b} share a parent and would also be a couple.'), { a: name(p.aId), b: name(p.bId) })
    }
  }
}

/** Asks before an impossible-looking link. True to go on: nothing looks wrong, or the person says to link them anyway. */
export function useLinkCheck() {
  const { t, graph, confirm } = useApp()
  const words = useProblemWords()
  return async (links: NewLink[], opts: { added?: Added; without?: string[] } = {}) => {
    const { added } = opts
    const persons = added ? [...graph.persons, { id: added.id, sex: added.sex, birthYear: yearOf(added.birthDate ?? '') }] : graph.persons
    const problems = problemsOfNew({ ...graph, persons }, links, new Set(opts.without))
    if (!problems.length) return true
    return confirm(t('This looks impossible'), t('Link anyway'), [...new Set(problems.map((p) => words(p, added)))].join(' '), true)
  }
}
