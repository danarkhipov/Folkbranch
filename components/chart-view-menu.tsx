'use client'
import { lazyPart } from './lazy'
import { FRAMES } from './window-frames'
import { useState } from 'react'
import { ArrowDownFromLine, ArrowUpFromLine, Check, CircleDot, ChevronsDownUp, GitFork, Network, UserRound, UsersRound, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { MenuRow } from '@/components/ui/menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useApp } from '@/lib/client'
import type { Scope } from '@/lib/graph/select'
import { personName } from '@/lib/types'
import type { ChartScope } from './chart-scope'
import { Mini } from './person-mini'
import { PickerButton } from '@/components/ui/select'
import { ActionIcon } from '@/components/ui/action-button'
import { RowLabel } from './row-label'

const PersonPopover = lazyPart(() => import('./person-pickers').then((m) => m.PersonPopover), { frame: 'trigger', rank: 3, name: 'merge' })
const FanChart = lazyPart(() => import('./fan-chart').then((m) => m.FanChart), { rank: 22, frame: FRAMES.fan })

/** The label of a row with a check at its end when it is the chosen one. */
const withMark = (label: React.ReactNode, on: boolean) => <span className="flex min-w-0 items-center gap-2">{label}{on && <Check size={15} className="flex-none" />}</span>

const SCOPES: [Exclude<Scope, 'all'>, string, string, LucideIcon][] = [
  ['ancestors', 'Ancestors', 'parents, grandparents and further back', ArrowUpFromLine],
  ['descendants', 'Descendants', 'children, grandchildren and further down', ArrowDownFromLine],
  ['near', 'Closest family', 'parents, spouses, children, brothers and sisters', UsersRound],
]

/** Which part of the family the chart shows. The person is chosen right here, or comes from the open card. */
export function ViewMenu({ scope, phoneBar }: { scope: ChartScope; phoneBar?: boolean }) {
  const { t, focusId, me, byId, family, canEdit, notify } = useApp()
  const [name, setName] = useState('')
  const [picked, setPicked] = useState<string | null>(null)
  const [fan, setFan] = useState<string | null>(null)
  const known = (id: string | null | undefined) => (id && byId.has(id) ? id : null)
  const root = known(picked) ?? known(focusId) ?? known(scope.rootId) ?? known(me.personId)
  const person = root ? byId.get(root)! : null
  const rootName = person ? personName(person) || t('Untitled') : ''
  const narrowed = scope.scope !== 'all' || scope.collapsed.length > 0
  const shownName = scope.rootId && byId.has(scope.rootId) ? personName(byId.get(scope.rootId)!) || t('Untitled') : ''
  const fail = (e: Error) => notify(`${t('Could not save')}: ${e.message}`)
  const canFold = !!root && (family.children.get(root)?.length ?? 0) > 0
  const row = 'aria-pressed:bg-muted'
  const pick = (id: string) => {
    setPicked(id)
    // Changing the person keeps the choice of who to show around them.
    if (scope.scope !== 'all') scope.show({ scope: scope.scope, rootId: id })
  }
  const label = (title: string, line: string) => <span className="min-w-0 flex-1"><span className="block">{t(title)}</span><span className="block text-xs leading-snug text-ink-soft">{t(line)}</span></span>
  return (
    <>
      <Popover surface="bottom">
        <PopoverTrigger asChild><Button variant="bar" className={phoneBar ? 'relative who-btn' : undefined} on={narrowed} title={t('Who to show')} data-hint={t('The whole family, or one person\'s ancestors, descendants or closest family.')} aria-label={t('Who to show')}><ActionIcon action="filter" size={phoneBar ? 18 : 15} /><RowLabel on={narrowed}>{t('Who to show')}</RowLabel>{phoneBar && narrowed && <span className="bar-badge" data-kind="on" aria-hidden />}</Button></PopoverTrigger>
        <PopoverContent side="top" align="start" collisionPadding={8} className="w-80 max-w-[calc(var(--app-w)-24px)] text-sm flex flex-col gap-0.5 p-2 max-h-[min(calc(var(--app-h)*.8),var(--radix-popover-content-available-height))] overflow-auto">
          <h3 className="text-base font-medium px-2 pb-1">{t('Who to show')}</h3>
          <MenuRow icon={Network} className={row} aria-pressed={!narrowed} onClick={scope.showAll}>{withMark(label('The whole family', 'everyone in the archive'), !narrowed)}</MenuRow>
          <div className="mt-2 flex flex-col gap-1 px-2 pb-1 text-xs text-ink-soft">
            {t('Only the part of the family around someone')}
            <PersonPopover onPick={pick}>
              <PickerButton>
                {person ? <Mini person={person} /> : <UserRound size={15} className="flex-none text-ink-soft" />}
                <span className={person ? 'min-w-0 flex-1' : 'min-w-0 flex-1 text-ink-faint'}>{person ? rootName : t('Choose a person')}</span>
              </PickerButton>
            </PersonPopover>
          </div>
          {SCOPES.map(([s, title, line, Icon]) => {
            const on = scope.scope === s && scope.rootId === root
            return <MenuRow key={s} icon={Icon} className={row} disabled={!root} aria-pressed={on} title={root ? undefined : t('Choose a person first')} onClick={() => scope.show({ scope: s, rootId: root })}>{withMark(label(title, line), on)}</MenuRow>
          })}
          {root && <MenuRow icon={CircleDot} className={row} onClick={() => setFan(root)}>{label('Ancestor fan', 'all ancestors in one picture')}</MenuRow>}
          {canFold && <MenuRow icon={ChevronsDownUp} className={row} onClick={() => scope.toggleCollapse(root!)}>{label(scope.collapsed.includes(root!) ? 'Show descendants' : 'Collapse descendants', 'on the chart only, the data stays')}</MenuRow>}
          {scope.views.length > 0 && <h3 className="text-xs text-ink-soft px-2 mt-3">{t('Saved views')}</h3>}
          {scope.views.map((v) => (
            <div key={v.id} className="flex items-center gap-1">
              <MenuRow icon={GitFork} className={row} aria-pressed={scope.activeId === v.id} onClick={() => scope.open(v)}><span className="truncate">{v.name}</span></MenuRow>
              {canEdit && <Button variant="bar" size="sm" icon title={`${t('Delete view')}: ${v.name}`} aria-label={`${t('Delete view')}: ${v.name}`} onClick={() => scope.remove(v.id).catch(fail)}><ActionIcon action="delete" size={14} /></Button>}
            </div>
          ))}
          {canEdit && narrowed && (
            <form className="flex flex-col gap-1 mt-3 px-2 text-xs text-ink-soft" onSubmit={(e) => { e.preventDefault(); if (name.trim()) scope.saveAs(name.trim()).then(() => setName('')).catch(fail) }}>
              <label htmlFor="view-name">{t('Save this view to come back to it or share it')}</label>
              <div className="flex gap-1.5"><Input id="view-name" placeholder={t('Mother\'s branch')} value={name} onChange={(e) => setName(e.target.value)} /><Button variant="secondary" disabled={!name.trim()}>{t('Save')}</Button></div>
            </form>
          )}
          {canEdit && Object.keys(scope.pins).length > 0 && <MenuRow className={`${row} mt-2`} onClick={() => scope.clearPins().catch(fail)}>{t('Put the cards back in place')}</MenuRow>}
        </PopoverContent>
      </Popover>
      {fan && <FanChart rootId={fan} onClose={() => setFan(null)} />}
      {narrowed && !phoneBar && (
        <span className="narrowed-chip flex items-center gap-1 pl-1.5 text-sm">
          <span className="max-w-48 truncate">{scope.scope === 'all' ? t('Some branches are collapsed') : `${t(SCOPES.find(([s]) => s === scope.scope)![1])}${shownName ? `: ${shownName}` : ''}`}</span>
          <Button variant="bar" size="xs" icon title={t('Show the whole family')} aria-label={t('Show the whole family')} onClick={scope.showAll}><ActionIcon action="clear" size={13} /></Button>
        </span>
      )}
    </>
  )
}
