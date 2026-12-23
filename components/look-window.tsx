'use client'
// Chart style: the one place where the owner chooses how the family's chart looks for everyone. Settings on the left, the
// family itself on the right, close up and from afar, redrawn at every press; on a phone the picture stands above the
// settings. Nothing is saved until Apply, and what was there before can be looked at beside the new look at any moment.
import { useId, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Check, Star } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Range } from '@/components/ui/file-input'
import { CloseButton } from '@/components/ui/icon-button'
import { PictureChoice } from '@/components/ui/picture-choice'
import { Segmented } from '@/components/ui/segmented'
import { Switch } from '@/components/ui/switch'
import { TabRow } from '@/components/ui/tab-row'
import { Tabs, TabsContent } from '@/components/ui/tabs'
import { DEFAULT_LOOK, LINE_COLORS, FRAME_COLORS, LOOK_CHOICES, LOOK_PRESETS, LOOK_RANGE, lookDiff, lookNotes, readLook, sameLook, visibleLookControls, type ChartLook, type PresetId } from '@/lib/chart-look'
import { useApp } from '@/lib/client'
import { styleFamily } from '@/lib/look-sample'
import { storedValue } from '@/lib/util/stored'
import { useChartLook, useSaveChartLook } from './chart-style'
import { LookHint } from './look-hint'
import { LinesPicture, LookPicture, PaperPicture, PortraitPicture } from './look-pictures'
import { LookPreview } from './look-preview'

type Tab = 'ready' | 'lines' | 'avatars' | 'sheet'
type Side = 'new' | 'old' | 'both'

/** Marks a phrase the translation tables must have: the words are looked up where they are shown. */
const i18n = (phrase: string) => phrase

const PRESET_NAMES: Record<PresetId, string> = { classic: i18n('Classic_look'), straight: i18n('Straight and clear'), soft: i18n('Soft_look'), album: i18n('Family album'), press: i18n('Paper print'), clear: i18n('High contrast') }
const COLOR_NAMES: Record<ChartLook['lineColor'] | 'same', string> = { same: i18n('As the lines'), classic: i18n('As it was'), grey: i18n('Grey_color'), ink: i18n('Ink_color'), teal: i18n('Teal_color'), olive: i18n('Olive_color'), plum: i18n('Plum_color') }
const FRAME_COLOR_NAMES: Record<ChartLook['frameColor'], string> = { sex: i18n('By sex'), ink: i18n('Ink_color'), stone: i18n('Grey_color'), gold: i18n('Gold_color'), teal: i18n('Teal_color') }
const NAMES = {
  route: { straight: i18n('Straight_route'), stepped: i18n('Stepped_route') },
  lines: { square: i18n('Sharp corners'), rounded: i18n('Round corners'), smooth: i18n('Smooth curves') },
  marriage: { single: i18n('Single line'), double: i18n('Double line') },
  shape: { circle: i18n('Circle'), rounded: i18n('Rounded square'), square: i18n('Square_shape') },
  frame: { none: i18n('No frame'), thin: i18n('Thin_frame'), normal: i18n('Regular_frame') },
  edge: { none: i18n('Plain_edge'), dashed: i18n('Dashes'), double: i18n('Double ring'), stamp: i18n('Postage stamp') },
  faces: { drawn: i18n('Drawn portrait'), silhouette: i18n('Silhouette'), initials: i18n('Initials') },
  paper: { landing: i18n('Folkbranch paper'), milk: i18n('Milk paper'), white: i18n('White paper'), watercolor: i18n('Watercolor paper'), linen: i18n('Linen cloth'), kraft: i18n('Kraft paper'), parchment: i18n('Parchment'), cardboard: i18n('Cardboard') },
  pattern: { dots: i18n('Dots_pattern'), grid: i18n('Squares_pattern'), none: i18n('No pattern') },
  contrast: { low: i18n('Faint_pattern'), medium: i18n('Clearer_pattern') },
} as const
/** What each part is called where the changes are listed. */
const PARTS: Record<keyof ChartLook, string> = {
  route: i18n('Way of the lines'), lines: i18n('Shape of the lines'), round: i18n('Roundness'), lineColor: i18n('Color of the lines'), unionColor: i18n('Color of the marriage line'), dot: i18n('Dots at the joins'), marriage: i18n('Marriage line'),
  shape: i18n('Shape of the portraits'), frame: i18n('Frame'), frameColor: i18n('Color of the frame'), mat: i18n('Light mat'), edge: i18n('Pattern at the edge'), faces: i18n('People without a photo'),
  paper: i18n('Paper'), pattern: i18n('Pattern'), contrast: i18n('Strength of the pattern'),
}
/** The owner's own find, kept on this device: to try other looks and come back to it. */
const mine = storedValue<ChartLook | null>('folkbranch.chart.look.mine', (raw) => (raw && raw !== 'null' ? readLook(raw) : null))

/** Settings beside the picture where there is width for both; under it on a phone held upright. */
const BESIDE = '(min-width: 640px)'
const useBeside = () => useSyncExternalStore(
  (changed) => { const m = matchMedia(BESIDE); m.addEventListener('change', changed); return () => m.removeEventListener('change', changed) },
  () => matchMedia(BESIDE).matches,
  () => true,
)

function Group({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-none flex-col gap-1.5">
      <div className="sticky top-0 z-[1] bg-background pt-2 pb-1"><h3 className="text-xs font-medium text-ink-soft">{title}</h3></div>
      {children}
      {hint && <p className="text-xs leading-snug text-ink-soft">{hint}</p>}
    </section>
  )
}

/** A value on a scale, with its name and what it is now. */
function Slide({ label, value, text, range, onChange }: { label: string; value: number; text: string; range: { min: number; max: number; step: number }; onChange: (value: number) => void }) {
  return (
    <label className="grid flex-none grid-cols-[1fr_auto] items-center gap-x-3 text-sm">
      <span className="min-w-0 flex-1 text-ink-soft">{label}</span>
      <Range aria-label={label} aria-valuetext={text} className="col-span-2 row-start-2 h-11 min-w-0" {...range} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <span className="col-start-2 row-start-1 text-right whitespace-nowrap tabular-nums">{text}</span>
    </label>
  )
}

const Swatch = ({ color }: { color: string }) => <span className="my-1 block size-6 rounded-full border border-ink/15" style={{ background: color }} />

export function LookWindow({ onClose }: { onClose: () => void }) {
  const { t, lang, notify } = useApp()
  const saved = useChartLook()
  const save = useSaveChartLook()
  const beside = useBeside()
  const id = useId()
  const [look, setLook] = useState(saved)
  const [tab, setTab] = useState<Tab>('ready')
  const [side, setSide] = useState<Side>('new')
  const [distance, setDistance] = useState<'near' | 'far'>('near')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState('')
  const kept = useSyncExternalStore(mine.subscribe, mine.get, () => null)
  const change = (patch: Partial<ChartLook>) => { setLook((now) => ({ ...now, ...patch })); if (side === 'old') setSide('new') }
  const changed = lookDiff(saved, look)
  const notes = useMemo(() => lookNotes(look), [look])
  // The people stay the same while the window is open, whoever edits the archive meanwhile.
  const [sample] = useState(() => styleFamily([[t('Grandfather'), t('Grandmother')], [t('Father'), t('Mother')], [t('Son'), t('Daughter')]], [t('Former wife'), t('Wife')]))

  const apply = async () => {
    if (!changed.length) return onClose()
    setBusy(true)
    setFailed('')
    try {
      await save(look)
      onClose()
      notify(t('The chart has its new look, for everyone.'), [{ label: t('Undo'), run: () => void save(saved).catch((e: Error) => notify(`${t('Could not save')}: ${e.message}`, [], true)) }])
    } catch (e) {
      setFailed((e as Error).message)
      setBusy(false)
    }
  }

  const visible = visibleLookControls(look)
  const standard = t('By default')
  const mark = (key: keyof ChartLook, value: unknown) => DEFAULT_LOOK[key] === value ? standard : undefined
  type Named = keyof typeof NAMES
  const options = <K extends Named>(key: K, picture: (look: ChartLook, value: ChartLook[K]) => ReactNode) =>
    (LOOK_CHOICES[key] as readonly unknown[] as readonly ChartLook[K][]).map((value) => ({ value, defaultLabel: mark(key, value), label: t((NAMES[key] as unknown as Record<ChartLook[K], string>)[value]), picture: picture({ ...look, [key]: value }, value) }))
  const pick = <K extends Named>(key: K, columns: 2 | 3 | 4, picture: (look: ChartLook, value: ChartLook[K]) => ReactNode) => (
    <Group title={t(PARTS[key])}>
      <PictureChoice label={t(PARTS[key])} value={(LOOK_CHOICES[key] as readonly unknown[]).includes(look[key]) ? look[key] : null} onChange={(value) => change({ [key]: value } as Partial<ChartLook>)} options={options(key, picture)} columns={columns} />
    </Group>
  )
  const colors = <K extends 'lineColor' | 'unionColor' | 'frameColor'>(key: K, names: Record<ChartLook[K], string>, colorOf: (value: ChartLook[K]) => ReactNode) => (
    <Group title={t(PARTS[key])}>
      <PictureChoice label={t(PARTS[key])} value={look[key]} onChange={(value) => change({ [key]: value } as Partial<ChartLook>)} columns={3}
        options={(LOOK_CHOICES[key] as readonly unknown[] as readonly ChartLook[K][]).map((value) => ({ value, defaultLabel: mark(key, value), label: t(names[value]), picture: colorOf(value) }))} />
    </Group>
  )
  const portrait = (l: ChartLook, value: string) => <PortraitPicture look={l} id={`${id}-${value}`} />

  const ready = LOOK_PRESETS.find((p) => sameLook(p.look, look))?.id ?? null
  const isMine = !!kept && sameLook(kept, look)
  const panels: Record<Tab, ReactNode> = {
    ready: <>
      <Group title={t('Ready looks')} hint={t('Start from one of these, then change what you like in the other tabs.')}>
        <PictureChoice label={t('Ready looks')} columns={2} value={isMine && !ready ? 'mine' : ready} onChange={(value) => change(value === 'mine' ? kept! : LOOK_PRESETS.find((p) => p.id === value)!.look)}
          options={[...LOOK_PRESETS.map((p) => ({ defaultLabel: p.id === 'classic' ? standard : undefined, value: p.id as PresetId | 'mine', label: t(PRESET_NAMES[p.id]), picture: <LookPicture look={p.look} id={`${id}-${p.id}`} /> })), ...(kept ? [{ value: 'mine' as const, label: t('My choice'), picture: <LookPicture look={kept} id={`${id}-mine`} /> }] : [])]} />
      </Group>
      <div className="flex flex-none flex-col items-start gap-1">
        <Button variant="secondary" disabled={isMine} onClick={() => mine.set(look)}>{isMine && <Check size={15} aria-hidden />}{t('Keep as my choice')}</Button>
        <p className="text-xs leading-snug text-ink-soft">{t('Kept on this device, so you can try other looks and come back to it.')}</p>
      </div>
    </>,
    lines: <>
      <Group title={t(PARTS.route)} hint={t(look.route === 'straight' ? 'Where there is room, the line from parents to child runs straight.' : 'People stand a little closer, and a line may step aside on its way.')}>
        <PictureChoice label={t(PARTS.route)} value={look.route} onChange={(route) => change({ route })} options={options('route', (l) => <LinesPicture look={l} route />)} columns={2} />
      </Group>
      {pick('lines', 3, (l) => <LinesPicture look={l} />)}
      {visible.round && <Slide label={t(PARTS.round)} value={look.round} text={`${Math.round(look.round * 100)}%`} range={LOOK_RANGE.round} onChange={(round) => change({ round })} />}
      {colors('lineColor', COLOR_NAMES, (v) => <Swatch color={LINE_COLORS[v]} />)}
      <label className="flex min-h-11 flex-none cursor-pointer items-center justify-between gap-3 text-sm">
        {t(PARTS.dot)}
        <Switch aria-label={t(PARTS.dot)} checked={look.dot !== 'none'} onChange={(on) => change({ dot: on ? (saved.dot === 'small' ? 'small' : 'normal') : 'none' })} />
      </label>
      {pick('marriage', 2, (l) => <LinesPicture look={l} />)}
      {colors('unionColor', COLOR_NAMES, (v) => <Swatch color={LINE_COLORS[v === 'same' ? look.lineColor : v]} />)}
    </>,
    avatars: <>
      {pick('shape', 3, portrait)}
      {pick('frame', 3, portrait)}
      {visible.frameColor && colors('frameColor', FRAME_COLOR_NAMES, (v) => (v === 'sex' ? <span className="my-1 flex"><Swatch color="var(--male)" /><span className="-ml-2"><Swatch color="var(--female)" /></span></span> : <Swatch color={FRAME_COLORS[v]} />))}
      {visible.edge && pick('edge', 2, portrait)}
      {pick('faces', 3, (l, value) => <PortraitPicture look={l} id={`${id}-${value}`} sex={sample.persons[0].sex} person={sample.persons[0]} />)}
      {visible.mat && <label className="flex flex-none cursor-pointer items-center gap-4">
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-sm text-ink">{t(PARTS.mat)}</span>
          <span className="text-xs leading-snug text-ink-soft">{t('A light edge around the portrait, so lines do not touch it.')}</span>
        </span>
        <Switch aria-label={t(PARTS.mat)} checked={look.mat} onChange={(mat) => change({ mat })} className="flex-none" />
      </label>}
    </>,
    sheet: <>
      {pick('paper', 2, (l) => <PaperPicture look={l} />)}
      {pick('pattern', 3, (l) => <PaperPicture look={l} />)}
      {visible.contrast && pick('contrast', 2, (l) => <PaperPicture look={l} />)}
      <p className="text-xs leading-snug text-ink-soft">{t('On paper the background stays white unless you ask for it in the print window.')}</p>
    </>,
  }

  const badge = (text: string) => <span className="pointer-events-none absolute left-2 top-2 z-10 rounded-md bg-background/90 px-2 py-0.5 text-xs text-ink-soft shadow-sm" aria-hidden>{text}</span>
  const scenes = (of: ChartLook, name: string) => (
    <div key={name} data-look-side={name} className="relative flex min-h-0 min-w-0 flex-1 flex-col">
      {(beside || distance === 'near') && <div className="relative flex min-h-0 flex-[1.1]">{badge(side === 'both' ? `${name}. ${t('Close up')}` : t('Close up'))}<LookPreview compact graph={sample} look={of} label={`${name}. ${t('Close up')}`} maxZoom={1.5} className="flex-1" /></div>}
      {(beside || distance === 'far') && <div className={beside ? 'relative flex min-h-0 flex-1 border-t border-border' : 'relative flex min-h-0 flex-1'}>{badge(side === 'both' ? `${name}. ${t('From afar')}` : t('From afar'))}<LookPreview compact graph={sample} look={of} label={`${name}. ${t('From afar')}`} maxZoom={0.45} className="flex-1" /></div>}
    </div>
  )
  const both = side === 'both' && beside
  const preview = (
    <div data-look="preview" className={beside ? 'flex min-h-0 min-w-0 flex-1 flex-col' : 'flex h-[46%] min-h-52 flex-none flex-col border-b border-border'}>
      <div className="flex min-h-0 flex-1">
        {(both || side === 'old') && scenes(saved, t('Before_look'))}
        {both && <span className="w-0.5 flex-none bg-border" />}
        {(both || side !== 'old') && scenes(look, t('Now_look'))}
      </div>
      <div className="flex flex-none flex-wrap items-center gap-x-3 border-t border-border bg-background px-2 py-1.5">
        <Segmented dense label={t('Compare')} value={!beside && side === 'both' ? 'new' : side} onChange={setSide} options={[{ value: 'old', label: t('Before_look') }, { value: 'new', label: t('Now_look') }, ...(beside ? [{ value: 'both' as const, label: t('Side by side') }] : [])]} />
        {!beside && <Segmented dense label={t('Distance')} value={distance} onChange={setDistance} options={[{ value: 'near', label: t('Close up') }, { value: 'far', label: t('From afar') }]} />}
        {beside && <p role="status" data-look="changes" className="line-clamp-2 h-8 min-w-0 flex-1 content-center text-xs leading-4 text-ink-soft">{changed.length ? `${t('Changed_parts')}: ${changed.slice(0, 4).map((key) => t(PARTS[key]).toLocaleLowerCase(lang)).join(', ')}${changed.length > 4 ? ` +${changed.length - 4}` : ''}` : t('Nothing is changed yet.')}</p>}
      </div>
    </div>
  )

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose() }}>
      <DialogContent showCloseButton={false} aria-describedby={undefined} data-look="window"
        // The tabs first, not the cross: a keyboard starts where the choices are.
        onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).querySelector<HTMLElement>('[role=tab][data-state=active]')?.focus() }}
        // A press beside the window does not throw away what was chosen.
        onInteractOutside={(e) => { if (changed.length) e.preventDefault() }}
        // As large as the screen, it does not grow into place: everything stands where it will be from the first frame.
        className="[overflow-wrap:anywhere] animate-none! flex h-[calc(var(--app-h)-1rem)] max-w-[calc(var(--app-w)-1rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(1280px,calc(var(--app-w)-1rem))]">
        <div className="flex flex-none items-center gap-2 border-b border-border py-1.5 pl-4 pr-2">
          <DialogTitle className="min-w-0 flex-1 font-serif text-lg font-medium">{t('Chart style')}</DialogTitle>
          <span className="flex max-w-[44%] items-center gap-1 text-xs text-ink-soft"><Star aria-hidden className="flex-none text-[var(--accent)]" size={12} fill="currentColor" />{standard}</span>
          <CloseButton onClick={onClose} />
        </div>
        <div className={beside ? 'flex min-h-0 flex-1 flex-row-reverse' : 'flex min-h-0 flex-1 flex-col'}>
          {preview}
          <div className={beside ? 'flex min-h-0 w-[360px] flex-none flex-col border-r border-border min-[1000px]:w-[376px]' : 'flex min-h-0 flex-1 flex-col'}>
            <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="min-h-0 flex-1 gap-0">
              <div className="flex-none border-b border-border px-3 py-2">
                <TabRow label={t('Chart style')} value={tab} tabs={[{ value: 'ready', label: t('Ready_tab') }, { value: 'lines', label: t('Lines_tab') }, { value: 'avatars', label: t('Portraits_tab') }, { value: 'sheet', label: t('Background') }]} />
              </div>
              <TabsContent key={tab} value={tab} data-look="settings" className="flex min-h-0 flex-col gap-4 overflow-y-auto overscroll-contain scroll-pt-9 px-3 pb-4 [scrollbar-gutter:stable]">{panels[tab]}</TabsContent>
            </Tabs>
            <div className="flex flex-none flex-col gap-1 border-t border-border px-3 pt-1 pb-2">
              {failed && <p role="alert" className="text-xs text-destructive">{t('Could not save')}: {failed}</p>}
              <LookHint notes={notes} rest={t('Everyone who opens the archive will see the chart this way.')} onFix={change} />
              <div className="flex items-center gap-1.5">
                <Button variant="ghost" className="-ml-1 min-w-0 px-2" disabled={busy || sameLook(look, DEFAULT_LOOK)} title={t('Back to the look the app came with')} onClick={() => change(DEFAULT_LOOK)}>{t('Reset')}</Button>
                <span className="flex-1" />
                <Button variant="secondary" className="px-3" disabled={busy} onClick={onClose}>{t('Cancel')}</Button>
                <Button variant="primary" className="px-3" disabled={busy || !changed.length} onClick={() => void apply()}>{t('Apply')}</Button>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
