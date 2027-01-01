'use client'
// Which part of the family goes on the page: the whole tree (as the chart shows it, or with what it has folded away),
// or one person's branch.
import { ArrowDown, ArrowUp } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Resettable } from '@/components/ui/resettable'
import { CheckRow } from '@/components/ui/checkbox'
import { Segmented } from '@/components/ui/segmented'
import { useApp } from '@/lib/client'
import { branchOf, subgraph, type Direction } from '@/lib/graph/select'
import { translate } from '@/lib/i18n'
import type { Family } from '@/lib/kinship'
import { isPrivate } from '@/lib/life'
import { personName, type Graph } from '@/lib/types'
import { PersonPicker, usePersonItems } from '../person-picker'
import { Section } from './print-parts'

export function usePrintScope({ shown, whole, family, focusId, hideLiving }: { shown: Graph; whole: Graph; family: Family; focusId: string | null; hideLiving: boolean }) {
  const { t } = useApp()
  const [part, setPart] = useState<'tree' | 'branch'>('tree')
  const [everyone, setEveryone] = useState(false)
  const [direction, setDirection] = useState<Direction>('both')
  const [defaultRoot] = useState(() => focusId ?? whole.persons.find((p) => !p.hidden)?.id ?? '')
  const [rootId, setRootId] = useState(defaultRoot)
  const people = usePersonItems({ persons: whole.persons })
  const narrowed = shown.persons.length < whole.persons.length
  const branch = useMemo(() => (part === 'branch' && rootId ? branchOf(family, direction, rootId) : null), [part, direction, rootId, family])
  const graph = useMemo(() => (branch ? subgraph(whole, (id) => branch.keep.has(id)) : everyone && narrowed ? whole : shown), [branch, everyone, narrowed, shown, whole])
  const root = whole.persons.find((p) => p.id === rootId)
  // A living person hidden on the cards is not named in the title, the caption or the file name either.
  const rootShown = root && !root.hidden && !(hideLiving && isPrivate(root)) ? personName(root) : t('Living relative')
  const partName = !branch || !root ? '' : `${({ up: t('Ancestors'), down: t('Descendants'), both: t('Branch') } as const)[direction]}: ${rootShown}`
  return { defaultRoot, part, setPart, everyone, setEveryone, direction, setDirection, rootId, setRootId, people, narrowed, branch, graph, rootShown, partName }
}

export function ScopeSection({ scope, counted, hideLiving, setHideLiving }: { scope: ReturnType<typeof usePrintScope>; counted: string; hideLiving: boolean; setHideLiving: (v: boolean) => void }) {
  const { t, canEdit, lang } = useApp()
  const { part, setPart, everyone, setEveryone, direction, setDirection, rootId, setRootId, people, narrowed, branch, rootShown } = scope
  const sentence = () => {
    if (!branch) return ''
    const list = [branch.ancestors && translate(lang, 'ancestors ({count})', { count: branch.ancestors }), branch.descendants && translate(lang, 'descendants ({count})', { count: branch.descendants }), branch.partners && translate(lang, 'their partners ({count})', { count: branch.partners })].filter(Boolean)
    return list.length
      ? translate(lang, 'In the file: {list}. {total} in all.', { list: [rootShown, ...list].join(', '), total: counted })
      : translate(lang, 'Only {name}: the tree has no one in this direction.', { name: rootShown })
  }
  return (
    <Section title={t('What to include')}>
      <Segmented dense fill label={t('What to include')} value={part} onChange={setPart} options={[{ value: 'tree', label: t('Whole tree') }, { value: 'branch', label: t('A person\'s branch') }]} />
      {part === 'branch' ? (
        <>
          <Resettable active={!!scope.defaultRoot && rootId !== scope.defaultRoot} label={t('Reset') + ' · ' + t('Whose branch')} onReset={() => setRootId(scope.defaultRoot)}>
            <PersonPicker aria-label={t('Whose branch')} value={rootId} onChange={setRootId} items={people} />
          </Resettable>
          <Segmented dense fill label={t('Which way')} value={direction} onChange={setDirection} options={[
            { value: 'up', label: t('Ancestors'), icon: <ArrowUp aria-hidden /> },
            { value: 'down', label: t('Descendants'), icon: <ArrowDown aria-hidden /> },
            { value: 'both', label: t('Both_directions') },
          ]} />
          <p data-print="included" className="text-xs leading-snug text-ink-soft">{sentence()}</p>
        </>
      ) : (
        <>
          <p data-print="included" className="text-xs text-ink-soft">{everyone && narrowed ? t('The whole family_nominative') : t('As the chart shows it now')}: {counted}</p>
          {narrowed && <CheckRow align="start" checked={everyone} onChange={(e) => setEveryone(e.target.checked)} label={t('Also what is hidden on the chart now')} />}
        </>
      )}
      {canEdit && <CheckRow align="start" checked={hideLiving} onChange={(e) => setHideLiving(e.target.checked)} label={t('Hide living relatives')} />}
    </Section>
  )
}
