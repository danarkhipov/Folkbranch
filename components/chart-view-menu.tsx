'use client'
import { ViewPrivacy } from '@/lib/chart-layers'
import { Resettable } from '@/components/ui/resettable'
import type { FamilyView } from './use-map-view'
import type { FanOptions } from './fan-chart'
import { lazyPart } from './lazy'
import { useLayoutEffect, useRef, useState } from 'react'
import { removeRootVar, setRootVar } from '@/lib/root-var'
import { Users, ArrowDownFromLine, ArrowLeft, ArrowUpFromLine, Check, ChevronsDownUp, GitFork, Hourglass, Network, UserRound, UsersRound, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { MenuRow } from '@/components/ui/menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useApp, useFocusId } from '@/lib/client'
import type { Scope } from '@/lib/graph/select'
import { personName } from '@/lib/types'
import type { ChartScope } from './chart-scope'
import { Mini } from './person-mini'
import { PickerButton } from '@/components/ui/picker-button'
import { ActionIcon } from '@/components/ui/action-button'
import { RowLabel } from './row-label'
import { Hint } from '@/components/ui/section'

export function ViewSettings({ children, hideLiving }: { children: React.ReactNode; hideLiving: boolean }) {
  const choice = useState(hideLiving)
  return <ViewPrivacy value={choice}>{children}</ViewPrivacy>
}

const People = lazyPart(() => import('./person-pickers').then((m) => m.Choices), { frame: 'fill', rank: 3, name: 'merge' })
/** The label of a row with a check at its end when it is the chosen one. */
const withMark = (label: React.ReactNode, on: boolean) => <span className="flex min-w-0 items-center gap-2">{label}{on && <Check size={15} className="flex-none" />}</span>

const SCOPES: [Exclude<Scope, 'all'>, string, string, LucideIcon][] = [
  ['ancestors', 'Ancestors', 'parents, grandparents and further back', ArrowUpFromLine],
  ['descendants', 'Descendants', 'children, grandchildren and further down', ArrowDownFromLine],
  ['hourglass', 'Hourglass', 'ancestors and descendants of one person', Hourglass],
  ['near', 'Closest family', 'parents, spouses, children, brothers and sisters', UsersRound],
]

/** Which part of the family the chart shows. The person is chosen right here, or comes from the open card. */
export function ViewMenu({ scope, phoneBar, map }: { scope: ChartScope; phoneBar?: boolean; map?: boolean }) {
  const { t, me, byId, family, canEdit, notify, viewInfo } = useApp()
  const focusId = useFocusId()
  const [name, setName] = useState('')
  const [picked, setPicked] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  type Target = Exclude<Scope, 'all'> | 'pick'
  const [choosing, choose] = useState<Target | null>(null)
  const known = (id: string | null | undefined) => (id && byId.has(id) ? id : null)
  const root = known(picked) ?? (scope.scope !== 'all' ? known(scope.rootId) : null) ?? known(focusId) ?? known(me.personId)
  const person = root ? byId.get(root)! : null
  const rootName = person ? personName(person) || t('Untitled') : ''
  const narrowed = scope.scope !== 'all' || scope.collapsed.length > 0
  const CurrentIcon = SCOPES.find(([s]) => s === scope.scope)?.[3] ?? (narrowed ? ChevronsDownUp : Users)
  const hint = viewInfo?.label ?? t("The whole family, or one person's ancestors, descendants or closest family.")
  const select = (target: Target, id: string | null) => {
    if (!id) return choose(target)
    choose(null)
    setPicked(id)
    if (target === 'pick') {
      if (scope.scope !== 'all' && scope.rootId !== id) scope.show({ scope: scope.scope, rootId: id })
      return
    }
    setOpen(false)
    scope.show({ scope: target, rootId: id })
  }
  const fail = (e: Error) => notify(`${t('Could not save')}: ${e.message}`)
  const canFold = !map && !!root && (family.children.get(root)?.length ?? 0) > 0
  const row = 'aria-pressed:bg-muted'
  const label = (title: string, line: string) => <span className="min-w-0 flex-1"><span className="block">{t(title)}</span><Hint>{t(line)}</Hint></span>
  return (
    <Popover surface="bottom" open={open} onOpenChange={(next) => { if (next) { setPicked(null); choose(null) } setOpen(next) }}>
        <PopoverTrigger asChild><Button variant="bar" className={phoneBar ? 'relative who-btn' : undefined} on={narrowed} title={t('Who to show')} data-hint={hint} aria-description={hint} aria-label={t('Who to show')}>
          <CurrentIcon size={phoneBar ? 18 : 16} /><RowLabel on={narrowed}>{t('Who to show')}</RowLabel>{phoneBar && narrowed && <span className="bar-badge" data-kind="on" aria-hidden />}</Button></PopoverTrigger>
        <PopoverContent side="top" align="start" collisionPadding={8} size="lg" className="text-sm flex flex-col gap-1 p-2 max-h-[min(calc(var(--app-h)*.8),var(--radix-popover-content-available-height))] overflow-auto">
          {choosing ? <>
            <Button leading={ArrowLeft} variant="ghost" className="justify-start" onClick={() => choose(null)}>{t('Choose a person')}</Button>
            <People onPick={id => select(choosing, id)} />
          </> : <>
            <h3 className="text-base font-medium px-2 pb-1">{t('Who to show')}</h3>
            <div className="px-2 mb-1">
              <Resettable active={!!picked || narrowed} label={t('Reset') + ' · ' + t('Who to show')} onReset={() => {
                setPicked(null)
                if (narrowed) scope.showAll()
              }}>
                <PickerButton onClick={() => choose('pick')} aria-description={t('Only the part of the family around someone')}>
                  {person ? <Mini person={person} /> : <UserRound size={15} className="flex-none text-ink-soft" />}
                  <span className={person ? 'min-w-0 flex-1' : 'min-w-0 flex-1 text-ink-faint'}>{person ? rootName : t('Choose a person')}</span>
                </PickerButton>
              </Resettable>
              {picked && scope.scope === 'all' && <Hint>{t('Choose who to show around {name}').replace('{name}', () => rootName)}</Hint>}
            </div>
            <MenuRow icon={Network} className={row} aria-pressed={!narrowed} onClick={() => { scope.showAll(); setOpen(false) }}>{withMark(label(narrowed ? 'Show the whole family' : 'The whole family', 'everyone in the archive'), !narrowed)}</MenuRow>
            {SCOPES.map(([s, title, line, Icon]) => {
              const on = scope.scope === s && scope.rootId === root
              return <MenuRow key={s} icon={Icon} className={row} aria-pressed={on} title={root ? undefined : t('Choose a person first')} onClick={() => select(s, root)}>{withMark(label(title, line), on)}</MenuRow>
            })}
            {canFold && <MenuRow icon={ChevronsDownUp} className={row} onClick={() => scope.toggleCollapse(root!)}>{label(scope.collapsed.includes(root!) ? 'Show descendants' : 'Collapse descendants', 'on the chart only, the data stays')}</MenuRow>}
            {scope.views.length > 0 && <h3 className="text-xs text-ink-soft px-2 mt-3">{t('Saved views')}</h3>}
            {scope.views.map((v) => (
              <div key={v.id} className="flex items-center gap-1">
                <MenuRow icon={GitFork} className={row} aria-pressed={scope.activeId === v.id} onClick={() => { scope.open(v); setOpen(false) }}><span className="truncate">{v.name}</span></MenuRow>
                {canEdit && <Button variant="bar" size="sm" icon title={`${t('Delete view')}: ${v.name}`} aria-label={`${t('Delete view')}: ${v.name}`} onClick={() => scope.remove(v.id).catch(fail)}><ActionIcon action="delete" size={14} /></Button>}
              </div>
            ))}
            {canEdit && narrowed && (
              <form className="flex flex-col gap-1 mt-3 px-2 text-xs text-ink-soft" onSubmit={(e) => { e.preventDefault(); if (name.trim()) scope.saveAs(name.trim()).then(() => setName('')).catch(fail) }}>
                <label htmlFor="view-name">{t('Save this view to come back to it or share it')}</label>
                <div className="flex gap-1.5"><Input id="view-name" placeholder={t('Mother\'s branch')} value={name} onChange={(e) => setName(e.target.value)} /><Button variant="secondary" disabled={!name.trim()}>{t('Save')}</Button></div>
              </form>
            )}
            {!map && canEdit && Object.keys(scope.pins).length > 0 && <MenuRow className={`${row} mt-2`} onClick={() => scope.clearPins().catch(fail)}>{t('Put the cards back in place')}</MenuRow>}
          </>}
        </PopoverContent>
    </Popover>
  )
}

const FanChart = lazyPart(() => import('./fan-chart').then((m) => m.FanChart), { rank: 22, frame: 'fill' })

const Timeline = lazyPart(() => import('./chart-views/timeline').then(m => m.Timeline), { rank: 22, frame: 'fill' })

export function FamilyPage({ active, root }: { active: FamilyView; root?: string | null }) {
  const focused = useFocusId()
  const [options, setOptions] = useState<FanOptions>({})
  const [picked, setPicked] = useState<string>()
  if (active === 'timeline') return <Timeline />
  if (active === 'fan') return <FanChart options={options} onOptions={setOptions} initialId={focused ?? root} selectedId={picked} onPick={setPicked} />
  return null
}

export function ScopeCaption() {
  const { t, viewInfo, graph, view } = useApp()
  const hasScope = !!viewInfo
  const caption = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = caption.current
    if (!el) return
    const measure = () => setRootVar('--scope-h', (el.offsetHeight + 8) + 'px')
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => { ro.disconnect(); removeRootVar('--scope-h') }
  }, [hasScope])
  return viewInfo && <div ref={caption} data-scope-label="" className="float absolute right-0 top-full mt-2 flex w-max max-w-[min(22rem,calc(var(--app-w)-24px))] items-center gap-1 py-0.5 pl-3 pr-1 text-xs min-[641px]:bottom-full min-[641px]:top-auto min-[641px]:mb-2">
        <span className="min-w-0 break-anywhere">{viewInfo.label}<span className="hidden min-[400px]:inline"> · {view.persons.length}/{graph.persons.length}</span></span>
        <Button variant="bar" icon title={t('Show the whole family')} aria-label={t('Show the whole family')} onClick={viewInfo.reset}><ActionIcon action="close" size={15} /></Button>
      </div>
}
