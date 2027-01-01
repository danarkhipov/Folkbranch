'use client'
import { Resettable } from '@/components/ui/resettable'
import { Select } from '@/components/ui/select'
import { useChartMarks, useMarkerWords } from './use-marker-kinds'
import { useCallback, useMemo, useState } from 'react'
import { DIALOG_BAR } from '@/components/ui/dialog'
import { PersonPicker, usePersonItems } from './person-picker'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Button } from '@/components/ui/button'
import { SlidersHorizontal } from 'lucide-react'
import { ACTIONS } from '@/components/ui/actions'
import { CheckRow } from '@/components/ui/checkbox'
import { DialogControl } from '@/components/ui/icon-button'
import { MenuRow } from '@/components/ui/menu'
import { Segmented } from '@/components/ui/segmented'
import { useChartLayers, useHideLiving } from '@/lib/chart-layers'
import { avatarUrl, useApp } from '@/lib/client'
import { fanGenerations, fanSlots, fanBranches } from '@/lib/graph/fan-slots'
import { hiddenInView } from '@/lib/graph/view-privacy'
import { fullName, lifeYears, lifeYearsShort, personName } from '@/lib/types'
import { FanPicture, fanRadii, type FanEntry } from './chart-views/fan-picture'
import './chart-views/fan.css'

export type FanOptions = { photos?: boolean; showDates?: boolean; places?: boolean; zoom?: boolean; depth?: string; compact?: boolean; markers?: boolean; branch?: string }

const RINGS = 5

export function FanChart({ options, onOptions, selectedId, initialId, onPick }: { options: FanOptions; onOptions: (value: FanOptions) => void; selectedId?: string; initialId?: string | null; onPick: (id: string) => void }) {
  const { t, graph, focus, dates, me, canEdit, family, lang } = useApp()
  const layers = useChartLayers()
  const { photos = layers.photos, showDates = layers.dates, places = true, zoom = false, compact = false, markers = false } = options
  const [hideLiving, setHideLiving] = useHideLiving()
  const kinship = layers.kinship
  const items = usePersonItems()
  // Mask the selected person in the controls too, without changing the branch the reader is looking at.
  const visibleItems = useMemo(() => hideLiving ? items.filter(p => p.person && !hiddenInView(p.person, true)) : items, [items, hideLiving])
  const [start] = useState(initialId)
  const picked = selectedId ?? start ?? me.personId
  // Start on a known branch when the chart has no selection. A hidden person never becomes the suggested center.
  const defaultId = useMemo(() => {
    const known = (id?: string | null) => items.find(item => item.id === id)?.id
    return known(start) ?? known(me.personId) ?? items.find(p => family.parents.get(p.id)?.length)?.id ?? items[0]?.id ?? ''
  }, [items, start, me.personId, family])
  const rootId = picked && items.some(item => item.id === picked) ? picked : defaultId
  const center = (id: string) => { onPick(id); onOptions({ ...options, branch: undefined, depth: undefined, zoom: false }) }
  const generations = useMemo(() => fanGenerations(rootId, graph), [rootId, graph])
  const maxDepth = Math.max(0, generations.length - 1)
  const end = Math.min(Number(options.depth ?? 3), maxDepth)
  const depth = Math.min(end, RINGS)
  const offset = end - depth
  const depths = useMemo(() => Array.from({ length: maxDepth }, (_, i) => ({ value: String(i + 1), label: String(i + 1) })), [maxDepth])
  const branches = useMemo(() => offset ? fanBranches(generations, graph, offset, end) : [], [generations, graph, offset, end])
  const branchId = options.branch && branches.includes(options.branch) ? options.branch : branches[0] ?? rootId
  const branchItems = useMemo(() => {
    const ids = new Set(branches)
    return visibleItems.filter(p => ids.has(p.id))
  }, [branches, visibleItems])
  const slots = useMemo(() => fanSlots(branchId, graph, depth), [branchId, graph, depth])
  const words = useMarkerWords()
  const shown = useMemo(() => slots.flatMap(level => level.flatMap(p => p && !hiddenInView(p, hideLiving) ? [p] : [])), [slots, hideLiving])
  const marks = useChartMarks(shown, { markers: markers && !compact, hidden: layers.hidden })
  const levels = useMemo(() => slots.map((level, g) => level.map((p): FanEntry | null => {
    if (!p) return null
    if (hiddenInView(p, hideLiving)) {
      const name = p.hidden ? t('Hidden') : t('Living relative')
      return { name, detail: name, place: '', years: '' }
    }
    const name = personName(p) || t('Untitled')
    const relation = !compact && kinship && g ? family.relation(branchId, p.id, lang)?.label : undefined
    const badges = marks.get(p.id)
    const years = !compact && showDates ? lifeYearsShort(p) : ''
    const place = !compact && places ? p.birthPlace : ''
    const detail = [fullName(p) || name, relation, years && lifeYears(p, '?', undefined, dates), place, badges?.map(words.label).join(', ')].filter(Boolean).join(' · ')
    const photo = !compact && photos && p.avatarMediaId && g < 3 ? avatarUrl(p) : undefined
    return { id: p.id, name, detail, relation, photo, years, place, badges }
  })), [slots, hideLiving, t, showDates, dates, photos, family, branchId, lang, kinship, places, compact, marks, words])
  const entries = levels.flat()
  const open = (id: string) => focus(id, { center: false })
  const radius = fanRadii(depth, compact).at(-1)!
  const viewport = useCallback((el: HTMLDivElement | null) => {
    if (!el) return
    el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2
    el.scrollTop = zoom ? el.scrollHeight - el.clientHeight : 0
  }, [zoom])
  const sides = depth > 0 && slots[1][0]?.sex === 'M' && slots[1][1]?.sex === 'F' && levels[1].every((p) => p?.id)
  const hint = sides ? t('Father\'s side on the left, mother\'s on the right. Press a person to open their card.') : t('Click a person to open their card.')
  return (
    <section className="family-page fan-dialog" aria-label={t('Ancestor fan')}>
        <div className={DIALOG_BAR}>
          <h2 className="min-w-0 flex-1 truncate font-serif font-semibold"><span className="sm:hidden">{t('Fan')}</span><span className="max-sm:hidden">{t('Ancestor fan')}</span></h2>
          <Popover modal>
            <PopoverTrigger asChild>
              <Button variant="bar" icon aria-label={t('Settings')} title={t('Settings')}><SlidersHorizontal size={17} /></Button>
            </PopoverTrigger>
            <PopoverContent align="end" size="md" className="grid gap-2 p-3 text-sm">
              <CheckRow label={t('Names only')} checked={compact} onChange={e => onOptions({ ...options, compact: e.target.checked })} />
              <CheckRow disabled={compact} label={t('Photos')} checked={!compact && photos} onChange={e => onOptions({ ...options, photos: e.target.checked })} />
              <CheckRow label={t('Life dates')} disabled={compact} checked={!compact && showDates} onChange={e => onOptions({ ...options, showDates: e.target.checked })} />
              <CheckRow label={t('Birthplace')} disabled={compact} checked={!compact && places} onChange={e => onOptions({ ...options, places: e.target.checked })} />
              <CheckRow disabled={compact} label={t('Genogram markers')} checked={!compact && markers} onChange={e => onOptions({ ...options, markers: e.target.checked })} />
              <Button variant="link" size="sm" leading={ACTIONS.restore.icon} className="justify-self-start" disabled={photos === layers.photos && showDates === layers.dates && places && !options.depth && !zoom && !compact && !markers} onClick={() => onOptions({})}>{t('Reset')}</Button>
              {canEdit && <CheckRow className="border-t pt-2" label={t('Hide living relatives')} checked={hideLiving} onChange={e => setHideLiving(e.target.checked)} />}
              {maxDepth > 0 && <Button variant="secondary" className="sm:hidden" leading={ACTIONS.print.icon} onClick={() => window.print()}>{t('Print or save as PDF')}</Button>}
            </PopoverContent>
          </Popover>
          {maxDepth > 0 && <DialogControl action={zoom ? 'zoomOut' : 'zoomIn'} label={zoom ? t('Show it whole') : t('Zoom in')} onClick={() => onOptions({ ...options, zoom: !zoom })} />}
          {maxDepth > 0 && <DialogControl className="max-sm:!hidden" action="print" label={t('Print or save as PDF')} onClick={() => window.print()} />}
        </div>
        <div className="fan-controls flex flex-none flex-wrap items-center gap-x-5 gap-y-1 border-b px-4 py-2">
          <div className="min-w-0 flex-[1_1_16rem] sm:max-w-sm">
            <Resettable active={rootId !== defaultId} label={t('Reset') + ' · ' + t('Center of the fan')} onReset={() => center(defaultId)}>
              <PersonPicker aria-label={t('Center of the fan')} items={visibleItems} placeholder={rootId ? t('Living relative') : undefined} value={rootId} onChange={center} />
            </Resettable>
          </div>
          {maxDepth > 1 && <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            {maxDepth <= RINGS ? t('Generations') : t('Through generation')}
            {maxDepth <= RINGS
              ? <Segmented label={t('Generations')} value={String(depth)} onChange={depth => onOptions({ ...options, depth, zoom: false })} options={depths} />
              : <Select aria-label={t('Through generation')} searchable={maxDepth > 10} value={String(end)} onChange={depth => onOptions({ ...options, depth, branch: undefined, zoom: false })} options={depths} className="w-24" />}
          </div>}
          {offset > 0 && <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
            <span>{t('Generations {range}').replace('{range}', offset + '–' + end)}</span>
            {branches.length > 1 && branchItems.length > 0 && <div className="min-w-0 max-w-64"><PersonPicker aria-label={t('Branch')} items={branchItems} placeholder={t('Living relative')} value={branchId} onChange={branch => onOptions({ ...options, branch })} /></div>}
          </div>}
        </div>
        <p className={maxDepth > 0 ? 'sr-only' : 'm-auto p-6 text-center'}>{maxDepth > 0 ? hint : t("This person's ancestors are not filled in yet.")}</p>
        {maxDepth > 0 && <div key={JSON.stringify([branchId, depth, compact])} className="fan-viewport min-h-0 flex-1 overflow-auto overscroll-contain" ref={viewport}>
          <div className={zoom ? 'fan-art enlarged mx-auto' : 'fan-art mx-auto'} style={zoom ? { width: radius * 2.7, minWidth: '135%', aspectRatio: '2 / 1.27' } : undefined}>
            <FanPicture key={branchId} compact={compact} levels={levels} label={t('Ancestor fan')} onOpen={open} />
          </div>
          {!zoom && <div className="fan-list mx-2 border-t py-2">
            {entries.map((p, i) => p?.id && <MenuRow key={i} onClick={() => open(p.id!)}>
              <span className="flex items-center gap-3 py-1.5">
                <span className="w-5 flex-none text-right text-xs tabular-nums text-ink-soft">{i + 1}</span>
                {p.photo && <img className="size-9 flex-none rounded-full object-cover" alt="" src={p.photo} />}
                <span className="min-w-0">
                  <span className="block font-serif font-medium">{p.name}</span>
                  {!compact && <span className="block text-xs text-ink-soft">{[p.relation, p.years, p.place, p.badges?.map(words.label).join(', ')].filter(Boolean).join(' · ')}</span>}
                </span>
              </span>
            </MenuRow>)}
          </div>}
        </div>}
    </section>
  )
}
