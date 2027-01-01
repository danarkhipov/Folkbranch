'use client'
// Adding a family link between the two: which one, and why the others are closed. Split from link-panel.tsx.
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { apiMade, useApp } from '@/lib/client'
import { qk } from '@/lib/query-keys'
import { linksOf } from '@/lib/relation-rules'
import { Button } from '@/components/ui/button'
import { Segmented } from '@/components/ui/segmented'
import { useLinkCheck } from './use-link-check'
import { nameOf, shortName, type GuessedLink } from './link-panel-shared'

/** Everyone below `id`, through every child link. */
function below(id: string, children: Map<string, string[]>) {
  const seen = new Set<string>()
  const walk = (x: string) => { for (const c of children.get(x) ?? []) if (!seen.has(c)) { seen.add(c); walk(c) } }
  walk(id)
  return seen
}

type Role = 'parent' | 'child' | 'spouse' | 'sibling'

export function KinSection({ a, b, guess, anchor, busy, setBusy, onClose }: {
  a: string; b: string; guess?: GuessedLink | null; anchor: () => () => void; busy: boolean; setBusy: (busy: boolean) => void; onClose: () => void
}) {
  const app = useApp()
  const { t, byId, family } = app
  const qc = useQueryClient()
  const check = useLinkCheck()
  const pa = byId.get(a), pb = byId.get(b)
  const short = (p: typeof pa, o: typeof pa) => shortName(p, o, t)
  const parentsA = family.parents.get(a) ?? [], parentsB = family.parents.get(b) ?? []
  const childrenOf = family.children
  const refusal = (role: Role): string => {
    // Only what cannot be stored at all is closed here; a link that merely looks wrong is asked about when it is made.
    if (role === 'parent' && below(a, childrenOf).has(b)) return t('This person is a descendant: they cannot also be a parent')
    if (role === 'child' && below(b, childrenOf).has(a)) return t('This person is an ancestor: they cannot also be a child')
    if (role === 'spouse' && (family.spouses.get(a) ?? []).includes(b)) return t('They are already a couple')
    if (role === 'sibling') {
      if (!parentsA.length) return t('Add their parents first: brothers and sisters share parents')
      if (parentsB.length) return t('This person already has parents')
      if (below(a, childrenOf).has(b) || below(b, childrenOf).has(a)) return t('A relative in a direct line cannot also be a brother or sister')
    }
    return ''
  }
  const roles: Role[] = ['parent', 'child', 'spouse', 'sibling']
  // Mounted only while nothing links them directly.
  const [role, setRole] = useState<Role | null>(() => (guess && !refusal(guess) ? guess : null))
  const [kind, setKind] = useState<'birth' | 'adopted' | 'foster' | 'step'>('birth')
  const [union, setUnion] = useState<'marriage' | 'civil'>('marriage')
  const sexB = pb?.sex
  const female = sexB === 'F'
  const kindWord = (k: 'birth' | 'adopted' | 'foster' | 'step') => k === 'birth' ? (female ? t('birth_feminine') : t('birth_masculine')) : k === 'adopted' ? (female ? t('adopted') : t('adopted_masculine')) : k === 'foster' ? t('foster') : role === 'child' ? t('stepchild') : t('step')
  const roleWord = (r: Role) => (r === 'parent' ? t('Parent') : r === 'child' ? t('Child') : r === 'spouse' ? t('Spouse') : t('Sibling'))

  const finish = async (said: string, id: string | null) => {
    await qc.invalidateQueries({ queryKey: qk.graph })
    qc.invalidateQueries({ queryKey: qk.history })
    app.notify(said, id ? [{ label: t('Undo'), run: () => void app.undoEntry(id) }] : [])
  }
  const addKinship = async () => {
    if (!role || busy || refusal(role)) return
    // A sibling shares the parents by birth; where none is recorded, the ones there are.
    const birth = family.birthParents.get(a) ?? []
    const shared = birth.length ? birth : parentsA.slice(0, 2)
    const spouses = family.spouses.get(a) ?? []
    const otherParentId = role === 'child' && spouses.length === 1 && !parentsB.length ? spouses[0] : null
    const way = role === 'parent' ? (female ? 'mother' : 'father') : role === 'child' ? (female ? 'daughter' : 'son') : 'spouse'
    const links = role === 'sibling' ? shared.map((parentId) => ({ type: 'parent' as const, parentId, childId: b })) : linksOf(way, a, b, otherParentId, kind)
    if (!(await check(links))) return
    setBusy(true)
    const cancel = anchor()
    const word = role === 'parent' ? (female ? t('mother') : sexB === 'M' ? t('father') : t('parent')) : role === 'child' ? (female ? t('daughter') : sexB === 'M' ? t('son') : t('child')) : role === 'spouse' ? t('spouse') : t('Sibling')
    let made: string | null = null
    try {
      if (role === 'sibling') made = (await apiMade('relations/set-parents', { json: { childId: b, parentIds: shared } })).historyId
      else made = (await apiMade('relations', { json: { type: way, to: a, other: b, otherParentId, ...(role === 'spouse' ? { unionKind: union } : kind !== 'birth' ? { kind } : {}) } })).historyId
    } catch (e) {
      cancel()
      setBusy(false)
      app.notify(`${t('Could not save')}: ${(e as Error).message}`)
      return
    }
    onClose()
    await finish(`${nameOf(pb, t)} — ${word}: ${nameOf(pa, t)}`, made)
  }

  return (

      <section aria-label={t('Add a family link')} className="flex flex-col gap-1.5 border-t border-border pt-2.5">
        <h3 className="text-xs font-medium text-ink-soft">{t('Add a family link')}</h3>
        <p className="text-xs leading-snug text-ink-soft">{t('How is {b} related to {a}?').replace('{b}', () => short(pb, pa)).replace('{a}', () => short(pa, pb))}</p>
        <Segmented fill label={t('Add a family link')} value={role ?? ''} onChange={v => { if (v) setRole(v) }} options={roles.map(value => {
          const why = refusal(value)
          return { value, label: roleWord(value), disabled: !!why, title: why || undefined }
        })} />
        {roles.filter((r) => refusal(r)).length > 0 && <p className="text-xs leading-snug text-ink-soft max-sm:hidden">{roles.filter((r) => refusal(r)).map((r) => `${roleWord(r)}: ${refusal(r)}`).join('. ')}</p>}
        {(role === 'parent' || role === 'child') && (
          <Segmented fill label={t('Relationship')} value={kind} onChange={setKind} options={(['birth', 'adopted', 'foster', 'step'] as const).map((k) => ({ value: k, label: kindWord(k) }))} />
        )}
        {role === 'spouse' && (
          <Segmented fill label={t('Union')} value={union} onChange={setUnion} options={(['marriage', 'civil'] as const).map((k) => ({ value: k, label: k === 'marriage' ? t('Marriage') : t('Unregistered') }))} />
        )}
        {role === 'sibling' && <p className="text-xs leading-snug text-ink-soft">{t('They will get the same parents.')}</p>}
        <Button type="button" variant="primary" className="self-start font-medium" disabled={!role || busy} onClick={() => void addKinship()}>
          {role ? `${t('Add')}: ${roleWord(role)}` : t('Choose a family link')}
        </Button>
      </section>
  )
}
