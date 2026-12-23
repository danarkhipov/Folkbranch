'use client'
import { CheckRow } from '@/components/ui/checkbox'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Ban, FileText, Grid2x2, Image as ImageIcon, PanelBottom, PanelLeft, PanelRight, PanelTop, PictureInPicture2, RectangleHorizontal, RectangleVertical, Type, WandSparkles } from 'lucide-react'
import { ACTIONS } from '@/components/ui/actions'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { useApp, useDates } from '@/lib/client'
import { AVATAR_CY, CARD_H } from '@/lib/graph/layout'
import { CUSTOM_LIMITS, MARGIN_PRESETS, PAPERS, type Paper } from '@/lib/graph/print-plan'
import { personName, type Graph } from '@/lib/types'
import type { Family } from '@/lib/kinship'
import { branchOf, subgraph, type Direction } from '@/lib/graph/select'
import { AIR, HEADER, imageBox, imagePixels, imageScale, MARGIN } from '@/lib/chart-image'
import { sheetsBox } from '@/lib/chart-paper'
import { type Placement } from '@/lib/print-legend'
import { PrintPreview, type PreviewJob } from './print-preview'
import { PersonPicker, usePersonItems } from './person-picker'
import { Segmented } from '@/components/ui/segmented'
import { ExportButton, ExportProgress, useExportStore, useRunning } from '@/components/ui/export-progress'
import type { ExportStep, ExportStore } from '@/lib/export/progress'
import type { ChartPhase, PortraitCache } from '@/lib/export/chart'
import { loadRenderJobs, warmRender } from '@/lib/export/render'
import { painted } from '@/lib/export/pace'
import { Select } from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import { translate } from '@/lib/i18n'
import { type PrintMarks } from '@/lib/chart-style'
import { CloseButton } from '@/components/ui/icon-button'
import { saveBlob } from '@/lib/util/download'
import { importRetry } from '@/lib/import-retry'
import { isStaleChunk } from '@/lib/sync/version'

import { usePrintModel, usePrintOptions, SIZES } from './print-model'

// What saving needs, fetched when it is asked for; and by the preparation for use without a connection (lazy.tsx), which
// calls this from here so that it fetches the very files these buttons will.
const loadChartExport = () => importRetry(() => Promise.all([import('@/lib/export/chart'), import('@/lib/print-marks')]))


/** Settings beside the preview where there is width for both; under it on a narrow or upright screen. */
const BESIDE = '(min-width: 900px), (min-width: 640px) and (orientation: landscape)'
const useBeside = () => useSyncExternalStore(
  (changed) => { const m = matchMedia(BESIDE); m.addEventListener('change', changed); return () => m.removeEventListener('change', changed) },
  () => matchMedia(BESIDE).matches,
  () => true,
)

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-1.5">
      <h3 className="text-xs font-medium text-ink-soft">{title}</h3>
      {children}
    </section>
  )
}

/** A setting on one line: its short name, then the control. */
function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="min-w-20 max-w-[40%] flex-none text-xs leading-tight break-anywhere text-ink-soft" aria-hidden>{label}</span>
      <div className="flex min-w-0 flex-1 items-center gap-1.5">{children}</div>
    </div>
  )
}

const swatch = (background: string) => <span aria-hidden className="size-4 rounded-full border border-ink/25" style={{ background }} />

/** The window stays while something is being made: Cancel is the way to stop it. */
function CloseUnlessBusy({ store, onClick }: { store: ExportStore; onClick: () => void }) {
  return <CloseButton disabled={useRunning(store) !== null} onClick={onClick} />
}

export function PrintDialog({ graph: shown, whole, family, focusId, onClose }: { graph: Graph; whole: Graph; family: Family; focusId: string | null; onClose: () => void }) {
  const { t, familyName, canEdit, lang } = useApp()
  const fmt = useDates()
  const store = useExportStore()
  const options = usePrintOptions()
  const { mode, setMode, paper, setPaper, sheet, setSheet, namePt, setNamePt, hideLiving, setHideLiving, genogram, setGenogram, placement, setPlacement, legendSize, setLegendSize, orientation, setOrientation, dpi, setDpi, background, setBackground, backgroundColor, setBackgroundColor, texture, setTexture, imageType, setImageType, encodeQuality, setEncodeQuality, fileType, setFileType, margin, setMargin, titleBlock, setTitleBlock, ground, setGround, sheetLegend, setSheetLegend, custom, setCustom, layers } = options
  // Which part of the family: the whole tree (as the chart shows it, or with what it has folded away), or one person's branch.
  const [part, setPart] = useState<'tree' | 'branch'>('tree')
  const [everyone, setEveryone] = useState(false)
  const [direction, setDirection] = useState<Direction>('both')
  const [rootId, setRootId] = useState(() => focusId ?? whole.persons.find((p) => !p.hidden)?.id ?? '')
  const people = usePersonItems({ persons: whole.persons })
  const narrowed = shown.persons.length < whole.persons.length
  const branch = useMemo(() => (part === 'branch' && rootId ? branchOf(family, direction, rootId) : null), [part, direction, rootId, family])
  const graph = useMemo(() => (branch ? subgraph(whole, (id) => branch.keep.has(id)) : everyone && narrowed ? whole : shown), [branch, everyone, narrowed, shown, whole])
  const root = whole.persons.find((p) => p.id === rootId)
  // A living person hidden on the cards is not named in the title, the caption or the file name either.
  const rootShown = root && !root.hidden && !(hideLiving && (root.living || root.keepPrivate)) ? personName(root) : t('Living relative')
  const partName = !branch || !root ? '' : `${({ up: t('Ancestors'), down: t('Descendants'), both: t('Branch') } as const)[direction]}: ${rootShown}`
  const { openedAt, printed, chartStyle, pageSheet, pictureSheet, ties, layout, marks, x, y, w, h, counted, customMm, paperName, block, compute, planned, plan, legend, quality } = usePrintModel(graph, whole, partName, options)
  const many = () => `${t('Laying out the chart')}: ${counted}…`
  const sheetLabels = (sheets: typeof plan) => sheets.sheets.map((one, i) => `${familyName}. ${t('Page_sheet')} ${i + 1} ${t('of')} ${sheets.sheets.length}, ${t('row')} ${one.row + 1}, ${t('place')} ${one.col + 1}`)
  const onPhase = (step: (s: ExportStep) => void, picture: boolean) => (phase: ChartPhase, done?: number, total?: number) => step(
    phase === 'portraits' ? { label: t('Drawing portraits'), done, total }
      : phase === 'load' ? { label: t('Getting ready…') }
      : phase === 'draw' ? { label: !picture && mode === 'sheets' ? t('Drawing the sheets') : t('Drawing the chart'), done, total }
        : { label: picture ? t('Compressing the picture…') : t('Compressing the file…') })
  const reason = (picture: boolean) => (e: unknown) => {
    const said = (e as Error).message
    if (isStaleChunk(e)) return t('This did not load. Check the connection.')
    if (picture && (said === 'too-large' || said === 'out-of-room')) return t('The chart is too large for one picture. Take one branch under “What to include”, or save a PDF.')
    return said === 'out-of-room' ? t('The browser ran out of memory. Take one branch under “What to include”.') : said
  }
  /** What both formats start with: the step shown, then the key laid out with the marker pictures in place. */
  const prepare = async (step: (s: ExportStep) => void) => {
    step({ label: many() })
    const [{ exportChart }, { readyMarks }] = await loadChartExport()
    const readied = await readyMarks(marks)
    // Laying out holds the page: the words are on the screen first.
    await painted()
    return { exportChart, readied, next: compute(readied, placement) }
  }

  const save = () => store.run(async ({ signal, step }) => {
    const { exportChart, readied, next } = await prepare(step)
    const svg = mode === 'one' && fileType === 'svg'
    const title = partName ? `${familyName}. ${partName}` : familyName
    const sheets = next.print?.plan ?? plan
    const common = { layout, persons: printed.persons, plan: sheets, title, hiddenLabel: t('Living relative'), marks: readied, ties, legend: next.print?.legend, legendBox: next.print?.legendBox, block, dates: layers.dates, sheet: pageSheet }
    const { blob } = await exportChart(svg ? { kind: 'svg', input: common } : {
      kind: 'pdf', input: { ...common, legendOn: sheetLegend },
      sheetLabels: sheetLabels(sheets),
    }, { photos: layers.photos, signal, onPhase: onPhase(step, false) })
    const name = svg ? `${familyName}-${paperName}.svg` : `${familyName}-${mode === 'one' ? paperName : `${sheet}-${sheets.sheets.length}`}.pdf`
    saveBlob(blob, name)
    return { name, bytes: blob.size }
  }, { key: 'file', first: { label: many() }, reason: reason(false) })

  // The picture's size in pixels, as the browser will make it.
  const pixels = imagePixels(planned.picture?.width ?? w, planned.picture?.height ?? h, dpi / 100)
  // A phone can hand the picture straight to a messenger; elsewhere it is downloaded.
  const canShare = typeof navigator !== 'undefined' && !!navigator.canShare?.({ files: [new File([''], 'x.png', { type: 'image/png' })] })
  const pictureInput = (readied: PrintMarks, next: ReturnType<typeof compute>, at: number) => ({
    layout, persons: printed.persons, title: familyName, subtitle: [partName || t('Family tree'), counted, fmt.moment(at)].join(' · '), hiddenLabel: t('Living relative'), madeWith: t('Made with Folkbranch'), marks: readied, ties, plan: next.picture ?? undefined, wanted: dpi / 100, background: imageType === 'jpeg' && background === 'none' ? 'white' as const : background, backgroundColor, sheet: pictureSheet, texture, format: imageType, quality: encodeQuality / 100, dates: layers.dates,
  })
  const picture = (share: boolean) => store.run(async ({ signal, step }) => {
    const { exportChart, readied, next } = await prepare(step)
    const result = await exportChart({ kind: 'picture', input: pictureInput(readied, next, Date.now()) }, { photos: layers.photos, signal, onPhase: onPhase(step, true) })
    const file = new File([result.blob], `${partName ? `${familyName} - ${partName}` : familyName}.${result.extension}`.replace(/[\\/:*?"<>|]/g, ''), { type: result.mime })
    const made = { name: file.name, bytes: file.size }
    if (!share) {
      saveBlob(file, file.name)
      return made
    }
    // The share menu opens only soon after a tap: after a long drawing the browser refuses, and the person taps once more.
    const send = () => navigator.share({ files: [file], title: familyName })
    step({ label: t('Opening the share menu…') }, { cancellable: false })
    try {
      await send()
      return made
    } catch (e) {
      if (!['AbortError', 'NotAllowedError'].includes((e as Error).name)) throw e
      return { ...made, action: { label: t('Send'), run: () => send().catch((x: Error) => { if (x.name !== 'AbortError') saveBlob(file, file.name) }) } }
    }
  }, { key: share ? 'share' : 'picture', first: { label: many() }, reason: reason(true) })
  // The preview: the file in small, made by the code that makes the file. A new job for every change that shows.
  const faces = useRef<PortraitCache>(new Map())
  useEffect(() => () => { for (const one of faces.current.values()) one.then((b) => b.close(), () => undefined) }, [])
  const job = useMemo((): PreviewJob => {
    const run = async (signal: AbortSignal, chart: (readied: PrintMarks, next: ReturnType<typeof compute>) => Parameters<Awaited<ReturnType<typeof loadChartExport>>[0]['exportChart']>[0]) => {
      const [{ exportChart }, { readyMarks }] = await loadChartExport()
      const readied = await readyMarks(marks)
      const result = await exportChart(chart(readied, compute(readied, placement)), { photos: layers.photos, signal, onPhase: () => undefined, cache: faces.current })
      return result.blob
    }
    if (mode === 'image') {
      const size = planned.picture ?? { width: w, height: h }
      const full = imageBox(size.width, size.height)
      return {
        of: [printed, mode], width: full.w, height: full.h, maxScale: imageScale(size.width, size.height, dpi / 100), transparent: background === 'none' && imageType !== 'jpeg',
        draw: (scale, signal, view) => run(signal, (readied, next) => ({ kind: 'picture', input: { ...pictureInput(readied, next, openedAt), scale, view } })),
      }
    }
    const full = sheetsBox(plan)
    return {
      of: [printed, mode], width: full.w, height: full.h, maxScale: 6,
      draw: (scale, signal, view) => run(signal, (readied, next) => {
        const sheets = next.print?.plan ?? plan
        return { kind: 'sheets', input: { layout, persons: printed.persons, plan: sheets, title: partName ? `${familyName}. ${partName}` : familyName, sheetLabels: sheetLabels(sheets), hiddenLabel: t('Living relative'), marks: readied, ties, legend: next.print?.legend, legendBox: next.print?.legendBox, legendOn: sheetLegend, block, dates: layers.dates, sheet: pageSheet, scale, view } }
      }),
    }
    // `planned` stands for the layout, the key and the paper; the rest is what else the drawing is made of.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, pageSheet, pictureSheet, planned, plan, marks, ties, layout, printed, block, sheetLegend, partName, familyName, lang, layers.photos, layers.dates, dpi, background, backgroundColor, texture, imageType, encodeQuality])

  // Where the page, the chart and the key stand, in the page's own units (the first sheet when there are many).
  const geometry = useMemo(() => {
    const cards = [...layout.cards.values()]
    let page: number[], at: (cx: number, cy: number) => [number, number], key: number[] | null = null, drawn = cards
    if (mode === 'image') {
      const pp = planned.picture
      const size = pp ?? { width: w, height: h, chartAt: { x: 0, y: 0 } }
      const full = imageBox(size.width, size.height)
      page = [full.w, full.h]
      at = (cx, cy) => [MARGIN + size.chartAt.x + cx - x, MARGIN + HEADER + AIR + size.chartAt.y + cy - y]
      if (pp?.legendBox) key = [MARGIN + pp.legendBox.x, MARGIN + HEADER + AIR + pp.legendBox.y, pp.legendBox.w, pp.legendBox.h]
    } else {
      const sheet = plan.sheets[0]
      page = [plan.widthPt, plan.heightPt]
      at = (cx, cy) => [plan.area.x + (cx - (sheet?.x0 ?? 0)) * plan.scale, plan.area.y + (cy - (sheet?.y0 ?? 0)) * plan.scale]
      if (sheet && plan.sheets.length > 1) drawn = cards.filter((c) => c.x >= sheet.x0 && c.x < sheet.x1 && c.y >= sheet.y0 - 1 && c.y < sheet.y1)
      const box = planned.print?.legendBox
      if (planned.print?.legend && box) key = [box.x, box.y, box.w, box.h]
    }
    const rects = drawn.map((c) => [...at(c.x - 40, c.y + AVATAR_CY - 33), ...at(c.x + 40, c.y + CARD_H - 30)])
    const round = (v: number[]) => v.map((n) => Math.round(n * 10) / 10)
    const chart = rects.length ? [Math.min(...rects.map((r) => r[0])), Math.min(...rects.map((r) => r[1])), Math.max(...rects.map((r) => r[2])), Math.max(...rects.map((r) => r[3]))] : null
    const keyBox = key && [key[0], key[1], key[0] + key[2], key[1] + key[3]]
    return JSON.stringify({
      page: round(page), chart: chart && round(chart), key: keyBox && round(keyBox), title: !!block, sheets: mode === 'sheets' ? plan.sheets.length : 1,
      markers: legend?.ops.filter((o) => o.k === 'marker').length ?? 0,
      words: legend?.ops.flatMap((o) => (o.k === 'text' ? [o.text] : [])) ?? [],
      cardsUnderKey: keyBox ? rects.filter((r) => r[2] > keyBox[0] && r[0] < keyBox[2] && r[3] > keyBox[1] && r[1] < keyBox[3]).length : 0,
      background: mode === 'image' ? (background === 'paper' ? chartStyle.sheet?.paper ?? '#fbf8f1' : background === 'color' ? backgroundColor : background === 'none' && imageType !== 'jpeg' ? 'none' : '#fff') : '#fff',
    })
  }, [mode, planned, plan, legend, block, layout, x, y, w, h, background, backgroundColor, imageType, chartStyle])

  const beside = useBeside()
  const tooLarge = !printed.persons.length
  const sentence = () => {
    if (!branch) return ''
    const list = [branch.ancestors && translate(lang, 'ancestors ({count})', { count: branch.ancestors }), branch.descendants && translate(lang, 'descendants ({count})', { count: branch.descendants }), branch.partners && translate(lang, 'their partners ({count})', { count: branch.partners })].filter(Boolean)
    return list.length
      ? translate(lang, 'In the file: {list}. {total} in all.', { list: [rootShown, ...list].join(', '), total: counted })
      : translate(lang, 'Only {name}: the tree has no one in this direction.', { name: rootShown })
  }

  const scope = (
    <Section title={t('What to include')}>
      <Segmented dense fill label={t('What to include')} value={part} onChange={setPart} options={[{ value: 'tree', label: t('Whole tree') }, { value: 'branch', label: t('A person\'s branch') }]} />
      {part === 'branch' ? (
        <>
          <PersonPicker aria-label={t('Whose branch')} value={rootId} onChange={setRootId} items={people} />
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

  const paperOptions = (mode === 'sheets' ? (['A4', 'A3', 'Letter', 'Tabloid'] as Paper[]) : (Object.keys(PAPERS) as Paper[])).map((p) => ({ value: p as string, label: `${p} · ${PAPERS[p][0]}×${PAPERS[p][1]}` }))
  const turn = (
    <Segmented dense fill iconOnly label={t('Orientation')} value={orientation} onChange={setOrientation} options={[
      { value: 'auto', label: t('Automatic'), title: t('Automatic'), icon: <WandSparkles aria-hidden /> },
      { value: 'portrait', label: t('Portrait'), title: t('Portrait'), icon: <RectangleVertical aria-hidden /> },
      { value: 'landscape', label: t('Landscape'), title: t('Landscape'), icon: <RectangleHorizontal aria-hidden /> },
    ]} />
  )
  const sheetSettings = (
    <Section title={t('How to save')}>
      <Segmented dense fill label={t('How to save')} value={mode} onChange={setMode} options={[
        { value: 'one', label: t('One sheet'), title: t('On one sheet'), icon: <FileText aria-hidden /> },
        { value: 'sheets', label: t('Sheets_taped'), title: t('Tape sheets together'), icon: <Grid2x2 aria-hidden /> },
        { value: 'image', label: t('Picture_short'), title: t('A picture to send'), icon: <ImageIcon aria-hidden /> },
      ]} />
      {mode !== 'image' && (
        <>
          <Line label={t('Paper')}>
            <Select size="sm" className="min-w-0 flex-1" aria-label={t('Paper')} value={mode === 'sheets' ? sheet : paper} onChange={(v) => (mode === 'sheets' ? setSheet(v as Paper) : setPaper(v as Paper | 'custom'))} options={mode === 'sheets' ? paperOptions : [...paperOptions, { value: 'custom', label: t('Custom size') }]} />
          </Line>
          <Line label={t('Orientation')}>{turn}</Line>
          {mode === 'one' && paper === 'custom' && (
            <div className="flex flex-col gap-1 text-xs text-ink-soft" data-print="custom">
              <div className="flex items-center gap-1.5">
                <Input size="sm" type="number" inputMode="decimal" aria-label={t('Width')} className="min-w-0 flex-1" value={String(custom.w)} min={custom.unit === 'in' ? CUSTOM_LIMITS.min / 25.4 : CUSTOM_LIMITS.min} max={custom.unit === 'in' ? CUSTOM_LIMITS.max / 25.4 : CUSTOM_LIMITS.max} onChange={(e) => setCustom({ ...custom, w: Number(e.target.value) })} />
                <span>×</span>
                <Input size="sm" type="number" inputMode="decimal" aria-label={t('Height')} className="min-w-0 flex-1" value={String(custom.h)} min={custom.unit === 'in' ? CUSTOM_LIMITS.min / 25.4 : CUSTOM_LIMITS.min} max={custom.unit === 'in' ? CUSTOM_LIMITS.max / 25.4 : CUSTOM_LIMITS.max} onChange={(e) => setCustom({ ...custom, h: Number(e.target.value) })} />
                <Select size="sm" aria-label={t('Unit')} className="w-18 flex-none" value={custom.unit} onChange={(v) => { const u = v as 'mm' | 'in'; if (u !== custom.unit) setCustom({ w: u === 'in' ? +(custom.w / 25.4).toFixed(2) : Math.round(custom.w * 25.4), h: u === 'in' ? +(custom.h / 25.4).toFixed(2) : Math.round(custom.h * 25.4), unit: u }) }} options={[{ value: 'mm', label: t('mm') }, { value: 'in', label: t('in') }]} />
              </div>
              <span data-print="aspect">{Math.round(customMm[0])} × {Math.round(customMm[1])} {t('mm')} · 1 : {(Math.max(...customMm) / Math.min(...customMm)).toFixed(2)}{custom.w * (custom.unit === 'in' ? 25.4 : 1) < CUSTOM_LIMITS.min || custom.h * (custom.unit === 'in' ? 25.4 : 1) < CUSTOM_LIMITS.min || custom.w * (custom.unit === 'in' ? 25.4 : 1) > CUSTOM_LIMITS.max || custom.h * (custom.unit === 'in' ? 25.4 : 1) > CUSTOM_LIMITS.max ? ` · ${translate(lang, 'Sizes from {min} to {max} mm are used.', { min: CUSTOM_LIMITS.min, max: CUSTOM_LIMITS.max })}` : ''}</span>
            </div>
          )}
          {mode === 'sheets' && (
            <Line label={t('Name size')}>
              <Select size="sm" className="min-w-0 flex-1" aria-label={t('Name size')} value={String(namePt)} onChange={(v) => setNamePt(Number(v))} options={SIZES.map((n) => ({ value: String(n), label: `${n} ${t('pt')}` }))} />
            </Line>
          )}
          <Line label={t('Margins')}>
            <Segmented dense fill label={t('Margins')} value={margin} onChange={setMargin} options={[
              { value: 'narrow', label: t('Narrow'), title: `${MARGIN_PRESETS.narrow} ${t('mm')}` },
              { value: 'normal', label: t('Normal'), title: `10 ${t('mm')}` },
              { value: 'wide', label: t('Wide'), title: `${MARGIN_PRESETS.wide} ${t('mm')}` },
            ]} />
          </Line>
        </>
      )}
      {mode === 'image' && (
        <Line label={t('Resolution')}>
          <Segmented dense fill label={t('Resolution')} value={String(dpi)} onChange={(v) => setDpi(Number(v))} options={[150, 300, 600].map((n) => ({ value: String(n), label: `${n}`, title: `${n} ${t('dpi')}` }))} />
        </Line>
      )}
    </Section>
  )

  const looks = (
    <Section title={t('Look_noun')}>
      <Line label={t('Legend_panel')}>
        <Select size="sm" className="min-w-0 flex-1" aria-label={t('Legend_panel')} value={placement === 'corner' && !planned.cornerFree ? 'auto' : placement} onChange={(v) => setPlacement(v as Placement)} options={[
          { value: 'auto', label: <span className="flex items-center gap-2"><WandSparkles size={14} /> {t('Automatic')}</span> },
          { value: 'left', label: <span className="flex items-center gap-2"><PanelLeft size={14} /> {t('Left')}</span> },
          { value: 'right', label: <span className="flex items-center gap-2"><PanelRight size={14} /> {t('Right')}</span> },
          { value: 'top', label: <span className="flex items-center gap-2"><PanelTop size={14} /> {t('Top')}</span> },
          { value: 'bottom', label: <span className="flex items-center gap-2"><PanelBottom size={14} /> {t('Bottom')}</span> },
          { value: 'corner', label: <span className="flex items-center gap-2"><PictureInPicture2 size={14} /> {t('In a free corner')}</span>, disabled: !planned.cornerFree },
          { value: 'none', label: <span className="flex items-center gap-2"><Ban size={14} /> {t('No legend')}</span> },
        ]} />
      </Line>
      {placement !== 'none' && (
        <Line label={t('Size')}>
          <Segmented dense fill iconOnly label={t('Legend size')} value={legendSize} onChange={setLegendSize} options={[
            { value: 'small', label: t('Small'), title: t('Small'), icon: <Type className="!size-3" aria-hidden /> },
            { value: 'medium', label: t('Medium'), title: t('Medium'), icon: <Type className="!size-4" aria-hidden /> },
            { value: 'large', label: t('Large'), title: t('Large'), icon: <Type className="!size-5" aria-hidden /> },
          ]} />
        </Line>
      )}
      {mode === 'image' && (
        <>
          <Line label={t('Background')}>
            <Segmented dense iconOnly label={t('Background')} value={background} onChange={setBackground} options={[
              { value: 'white', label: t('White'), title: t('White'), icon: swatch('#fff') },
              { value: 'paper', label: t('Paper tone'), title: t('Paper tone'), icon: swatch(chartStyle.sheet?.paper ?? '#f3ead6') },
              { value: 'color', label: t('Custom color'), title: t('Custom color'), icon: swatch('conic-gradient(#e8a0a0, #e8d9a0, #a8d8a8, #a0c4e8, #c8a8e0, #e8a0a0)') },
              { value: 'none', label: t('Transparent'), title: t('Transparent'), icon: swatch('repeating-conic-gradient(#b9b2a3 0 25%, #fff 0 50%) 0 0 / 8px 8px') },
            ]} />
            {background === 'color' && <Input size="sm" type="color" aria-label={t('Background color')} className="min-w-0 flex-1 p-1" value={backgroundColor} onChange={(e) => setBackgroundColor(e.target.value)} />}
          </Line>
          <Line label={t('Texture')}>
            <Segmented dense fill label={t('Texture')} value={texture} onChange={setTexture} options={[{ value: 'none', label: t('None') }, { value: 'linen', label: t('Linen') }, { value: 'speckle', label: t('Grain') }]} />
          </Line>
        </>
      )}
      <CheckRow align="start" checked={genogram} onChange={(e) => setGenogram(e.target.checked)} label={t('Genogram: markers and relationship lines')} />
      {mode === 'sheets' && placement !== 'none' && <CheckRow align="start" checked={sheetLegend === 'every'} onChange={(e) => setSheetLegend(e.target.checked ? 'every' : 'first')} label={t('Legend on every sheet')} />}
      {(mode === 'image' ? background === 'paper' && chartStyle.sheet?.tile : chartStyle.sheet) && <CheckRow align="start" checked={ground} onChange={(e) => setGround(e.target.checked)} label={t('Print the chart\'s paper and pattern too')} />}
      {mode === 'one' && <CheckRow align="start" checked={titleBlock} onChange={(e) => setTitleBlock(e.target.checked)} label={t('Title block: family, people, date')} />}
      {planned.print?.squeezed && <p className="text-xs text-rust">{t('The legend is long, so its text is small.')}</p>}
    </Section>
  )

  const file = mode !== 'sheets' && (
    <Section title={t('File_noun')}>
      {mode === 'one' ? (
        <Segmented dense fill label={t('File type')} value={fileType} onChange={setFileType} options={[{ value: 'pdf', label: 'PDF' }, { value: 'svg', label: 'SVG' }]} />
      ) : (
        <>
          <Segmented dense fill label={t('Image format')} value={imageType} onChange={setImageType} options={[{ value: 'png', label: 'PNG' }, { value: 'jpeg', label: 'JPEG' }, { value: 'webp', label: 'WebP' }]} />
          {imageType !== 'png' && (
            <Line label={t('Image quality')}>
              <Segmented dense fill label={t('Image quality')} value={String(encodeQuality)} onChange={(v) => setEncodeQuality(Number(v))} options={[{ value: '65', label: '65%', title: t('Small file') }, { value: '80', label: '80%', title: t('Balanced') }, { value: '92', label: '92%', title: t('High quality') }]} />
            </Line>
          )}
          {imageType === 'jpeg' && background === 'none' && <p className="text-xs text-ink-soft">{t('JPEG does not support transparency; white will be used.')}</p>}
        </>
      )}
    </Section>
  )

  return (
    <Dialog open onOpenChange={(o) => !o && store.get().status !== 'running' && onClose()}>
      <DialogContent showCloseButton={false} aria-describedby={undefined} data-print="dialog" className="flex h-[calc(var(--app-h)-1rem)] max-w-[calc(var(--app-w)-1rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(1280px,calc(var(--app-w)-1rem))]">
        <div className="flex flex-none items-center gap-2 border-b border-border py-1.5 pl-4 pr-2">
          <DialogTitle className="min-w-0 flex-1 font-serif font-medium text-lg">{t('Print or picture')}</DialogTitle>
          <CloseUnlessBusy store={store} onClick={onClose} />
        </div>
        <div className={beside ? 'flex min-h-0 flex-1 flex-row' : 'flex min-h-0 flex-1 flex-col'}>
          <PrintPreview
            job={job} geometry={geometry} label={t('How the chart fits on paper')}
            words={{ drawing: t('Drawing the preview…'), failed: t('This did not load. Check the connection.'), zoomIn: t('Zoom in_near'), zoomOut: t('Zoom out_far'), whole: t('Show it whole') }}
            // Under each other the preview takes the drawing's own shape, up to a share of the screen: the settings get the rest.
            className={beside ? 'm-2 min-w-0 flex-1' : 'm-2 mb-0 w-[calc(100%-1rem)] max-h-[38dvh] min-h-44 flex-none sm:max-h-[46dvh]'} fitHeight={!beside}
          />
          <div className={beside ? 'flex w-[300px] min-h-0 flex-none flex-col border-l border-border min-[900px]:w-[348px]' : 'flex min-h-0 flex-1 flex-col'}>
            <div data-print="settings" className={beside ? 'flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overflow-x-hidden overscroll-contain px-3 py-3 text-sm' : 'grid min-h-0 flex-1 grid-cols-1 content-start gap-x-5 gap-y-4 overflow-y-auto overflow-x-hidden overscroll-contain px-3 py-3 text-sm sm:grid-cols-2'}>
              <div className="flex min-w-0 flex-col gap-4">{scope}{sheetSettings}</div>
              <div className="flex min-w-0 flex-col gap-4">{looks}{file}</div>
            </div>
            <div data-print="actions" className="flex max-h-[60%] flex-none flex-col gap-2 overflow-y-auto border-t border-border px-3 py-2 text-sm">
              {mode === 'image' ? (
                <div role="status" className="text-xs leading-snug text-ink-soft">
                  <p>{t('Size')}: <b className="font-medium text-ink">{pixels.w.toLocaleString(lang)} × {pixels.h.toLocaleString(lang)} {t('px')}</b></p>
                  {pixels.lowered && <p className="text-rust">{part === 'tree' ? t('The family is large, so the picture is smaller. Take one branch above, under “What to include”.') : t('The branch is large, so the picture is smaller. For larger names take a smaller branch, or save a PDF.')}</p>}
                </div>
              ) : (
                <div role="status" className="text-xs leading-snug text-ink-soft">
                  <p>{t('Names on paper')}: <b className="font-medium text-ink">{plan.namePt.toFixed(1)} {t('pt')}</b>{mode === 'sheets' && <> · {t('Sheets')}: <b className="font-medium text-ink">{plan.sheets.length}</b></>}</p>
                  {quality === 'tiny' && <p className="text-destructive">{t('Too small to read. Take larger paper or print one branch.')}</p>}
                  {quality === 'small' && <p className="text-rust">{t('Rather small, but readable up close.')}</p>}
                  {plan.cutsCard && <p className="text-destructive">{t('At this size some cards are cut between sheets. Choose another size.')}</p>}
                </div>
              )}
              {mode === 'image' ? (
                <div className="flex gap-2">
                  <ExportButton store={store} id="picture" variant="primary" className="flex-1" disabled={tooLarge} busy={t('Preparing…')} leading={ACTIONS.download.icon} onClick={() => void picture(false)}>{t('Download the picture')}</ExportButton>
                  {canShare && <ExportButton store={store} id="share" variant="secondary" disabled={tooLarge} busy={t('Preparing…')} leading={ACTIONS.share.icon} onClick={() => void picture(true)}>{t('Send')}</ExportButton>}
                </div>
              ) : (
                <ExportButton store={store} id="file" variant="primary" disabled={tooLarge} busy={t('Preparing…')} leading={ACTIONS.download.icon} onClick={() => void save()}>{mode === 'one' && fileType === 'svg' ? t('Download SVG') : t('Download PDF')}</ExportButton>
              )}
              <ExportProgress store={store} t={t} lang={lang} />
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

PrintDialog.prepare = () => Promise.all([loadChartExport(), loadRenderJobs()])
/** What the preview is drawn with (lazy.tsx): asked for with the window itself, so a press does not wait for it. */
PrintDialog.look = () => Promise.all([loadChartExport(), warmRender()])
