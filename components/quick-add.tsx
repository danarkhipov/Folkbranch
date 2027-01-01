'use client'
import { Resettable } from '@/components/ui/resettable'
import { useMemo, useState } from 'react'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { useFormCopy, api, useApp, useWrite, type QuickType } from '@/lib/client'
import { childSurname, parseTypedName as parseName, splitPatronymic } from '@/lib/names'
import { personName, type Person } from '@/lib/types'
import { linksOf } from '@/lib/relation-rules'
import { useLinkCheck } from './use-link-check'
import { foldText } from '@/lib/util/fold'

import { PersonRow } from './person-row'
import { PersonPicker, usePersonItems } from './person-picker'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Segmented } from '@/components/ui/segmented'
import { QUICK_CHOICES, QUICK_TITLE, quickRelative, type Relative } from './quick-titles'
import { Notice } from '@/components/ui/notice'

/** "1920 – 1985", "1920-", "~1876": birth and death as typed. */
function parseYears(s: string) {
  const [b, d] = s.split(/\s*[–—-]\s*/)
  return { birthDate: (b ?? '').trim(), deathDate: (d ?? '').trim() }
}

type State = { type: QuickType; to: string; otherParent?: string } | { type: null; to: null; at?: { x: number; rank: number } } | null

/** One window for adding a relative: type a name, pick an existing person or press Enter. */
/** Stands for the person being typed while their links are judged. */
const NEW = 'tmp_typed'

export function QuickAdd({ state, onClose, anchorForEdit }: { state: State; onClose: (createdId?: string) => void; anchorForEdit: (id: string) => (() => void) | undefined }) {
  const { t, byId, family, graph } = useApp()
  const check = useLinkCheck()
  // The closing animation still draws the window, so it keeps showing the last request.
  const [held, setHeld] = useState(state)
  if (state && state !== held) setHeld(state)
  const shown = state ?? held
  const target = shown?.to ? byId.get(shown.to) : undefined
  const choices = shown?.type ? QUICK_CHOICES[shown.type] : undefined
  const [picked, setPicked] = useState<Relative | null>(null)
  // Offer first the parent who is still missing.
  const type = quickRelative(shown?.type, shown?.to, byId, family, picked)
  const isChild = type === 'son' || type === 'daughter'
  const spouses = target ? family.spouses.get(target.id) ?? [] : []
  const spouseItems = usePersonItems({ only: spouses })
  const [name, setName] = useState('')
  const [years, setYears] = useState('')
  const [other, setOther] = useState<string | null | undefined>(undefined)
  const given = shown && 'otherParent' in shown ? shown.otherParent : undefined
  const otherParent = other === undefined ? given ?? spouses[0] ?? null : other

  const accepted = useFormCopy(t('Full name'), state ? [name, years].join('\n') : null)
  const reset = (id?: string) => { if (id) accepted(); setName(''); setYears(''); setOther(undefined); setPicked(null); onClose(id) }

  const writeRelation = async <T,>(write: () => Promise<T>) => {
    const cancelAnchor = shown?.to ? anchorForEdit(shown.to) : undefined
    try { return await write() } catch (err) { cancelAnchor?.(); throw err }
  }

  /** The person as typed, before there is a card. */
  const typedPerson = () => {
    const { givenName: typed, surname: typedSurname } = parseName(name)
    // "Oleg Petrovich Petrov": the patronymic goes to its own field, not into the given name.
    const [givenName, patronymic] = splitPatronymic(typed)
    // Children inherit the father's surname in their own form unless one was typed: a son added from his mother's
    // card is Petrov, not Petrova, and a daughter added from her father's card is Petrova.
    const childSex = type === 'son' ? 'M' : type === 'daughter' ? 'F' : 'U'
    const parentsOf = isChild ? [target, otherParent ? byId.get(otherParent) : undefined].filter((p): p is Person => !!p) : []
    const surname = typedSurname || (isChild ? childSurname(parentsOf, childSex) : '')
    return {
      givenName, ...(patronymic ? { patronymic } : {}), surname, ...parseYears(years),
      // A spouse is assumed to be of the other sex; the panel can change it.
      ...(type === 'spouse' && target?.sex === 'M' ? { sex: 'F' } : type === 'spouse' && target?.sex === 'F' ? { sex: 'M' } : {}),
    }
  }
  const linksTo = (other: string) => (type && shown?.to ? linksOf(type, shown.to, other, isChild ? otherParent : null) : [])
  const create = useWrite(async () => {
    const person = typedPerson()
    const body = type ? { person, relation: { type, to: shown!.to!, otherParentId: isChild ? otherParent : null } } : { person }
    return writeRelation(() => api<Person>('persons', { json: body }))
  })
  const linkExisting = useWrite((id: string) => writeRelation(() => api('relations', { json: { type, to: shown!.to, other: id, otherParentId: isChild ? otherParent : null } })))

  const matches = useMemo(() => {
    const q = foldText(name)
    if (q.length < 2 || !shown?.to) return []
    return graph.persons.filter((p) => !p.hidden && p.id !== shown.to && foldText(personName(p)).includes(q)).slice(0, 4)
  }, [name, graph, shown])

  const submit = async () => {
    if (!name.trim()) return
    const person = typedPerson()
    const sex = type === 'father' || type === 'son' ? 'M' : type === 'mother' || type === 'daughter' ? 'F' : 'sex' in person ? person.sex : undefined
    if (!(await check(linksTo(NEW), { added: { id: NEW, name: name.trim(), sex, birthDate: person.birthDate } }))) return
    const p = await create.mutateAsync()
    reset(p.id)
  }

  return (
    <Dialog open={!!state} onOpenChange={(o) => !o && reset()}>
      <DialogContent className="gap-3" onInteractOutside={(e) => { if (name.trim()) e.preventDefault() }}>
        <DialogTitle className="pr-8">
          {type ? t(QUICK_TITLE[type]) : t(graph.persons.length ? 'A new person, no relation yet' : 'First person in the archive')}
          {target && <span className="block font-sans font-normal text-xs text-ink-soft mt-0.5">{personName(target)}</span>}
        </DialogTitle>
        {choices && (
          <Segmented fill label={t('Relationship')} value={type ?? choices[0][0]} onChange={setPicked} options={choices.map(([value, label]) => ({ value, label: t(label) }))} />
        )}
        <form onSubmit={(e) => { e.preventDefault(); submit() }} className="flex flex-col gap-2">
          {/* Named above, not only inside: once something is typed a placeholder says nothing, and a surname went into the years. */}
          <Field label={t('Full name')}><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} /></Field>
          {matches.length > 0 && (
            <div className="flex flex-col rounded-lg border border-border overflow-hidden">
              <span className="px-2 pt-1 text-xs text-ink-soft">{t('Already in the archive_exists')}</span>
              {matches.map((m) => (
                <PersonRow key={m.id} person={m} size={22} onClick={async () => { if (!(await check(linksTo(m.id)))) return; await linkExisting.mutateAsync(m.id); reset(m.id) }} />
              ))}
            </div>
          )}
          <Field label={t('Years of life_years')}><Input value={years} onChange={(e) => setYears(e.target.value)} placeholder={t('e.g. 1920 – 1985')} /></Field>
          {isChild && spouses.length > 0 && (
            <Field group label={t('Other parent')}>
              <Resettable active={!!otherParent} label={t('Clear') + ' · ' + t('Other parent')} onReset={() => setOther(null)}>
                <PersonPicker className="flex-1" aria-label={t('Other parent')} value={otherParent ?? ''} onChange={(v) => setOther(v || null)} items={spouseItems} extra={[{ id: '', label: t('Not given') }]} />
              </Resettable>
            </Field>
          )}
          {(create.error || linkExisting.error) && <Notice>{t('Could not save')}: {String((create.error ?? linkExisting.error)?.message)}</Notice>}
          <Button size="lg" className="mt-1" disabled={!name.trim()} loading={create.isPending}>
            {t('Add')}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
