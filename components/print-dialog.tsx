'use client'
import { Checkbox, Radio } from '@/components/ui/checkbox'
import { useEffect, useMemo, useState } from 'react'
import { Ban, Download, PanelBottom, PanelLeft, PanelRight, PanelTop, PictureInPicture2, Share2, WandSparkles } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { useApp, useDates } from '@/lib/client'
import { CARD_H, layoutFamily } from '@/lib/graph/layout'
import { CUSTOM_LIMITS, MARGIN_PRESETS, PAPERS, readability, type MarginPreset, type Paper, type PaperLike } from '@/lib/graph/print-plan'
import { compareNames, lifeYearsShort, personName, type Graph, type Person } from '@/lib/types'
import type { Family } from '@/lib/kinship'
import { peopleInScope, subgraph, type Scope } from '@/lib/graph/select'
import { imagePixels } from '@/lib/chart-image'
import { CIVIL_DASH, LINE_DASH, SYMBOLS, swatchShapes, usedSymbols } from '@/lib/legend-symbols'
import { printLegendModel } from '@/lib/legend-layout'
import { planPicture, planPrint, titleHeight, titleScale, META_PT, TITLE_PT, type LegendSize, type Orientation, type Placement } from '@/lib/print-legend'
import { loadPrintFonts, measureLegendText } from '@/lib/print-fonts'
import { LegendSvg } from './legend-svg'
import { Select } from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import { translate } from '@/lib/i18n'
import { useChartLayers } from '@/lib/chart-layers'
import { chartMarks, colorOf, legendOf, markerRules, MARKS_ON_CARD, shownToReaders, type MarkerKind } from '@/lib/genogram'
import { iconPaths } from '@/lib/genogram-paths'
import { TIE_STUB_TEXT, type PrintMark, type PrintMarks, type PrintTie, type PrintTieLegend } from '@/lib/chart-style'
import { tieKinds, tieRules, tieShownToReaders } from '@/lib/genogram-ties'
import { layoutTies, tieLegendOf, tieSwatch } from '@/lib/graph/ties'
import { useMarkerKinds, useMarkerWords } from './genogram'
import { useTieWords } from './genogram-ties'
import { MARKER_ICONS, markerIcon } from './genogram-icons'
import { isImageIcon } from '@/lib/marker-image'

const SIZES = [7, 8, 9, 10, 12]
const TIE_KINDS = new Map(tieKinds([]).map((k) => [k.id, k]))
// In v1 all relationship kinds are catalogue kinds; hiding one from the picker does not change its reader rules.
const TIE_READER_RULES = tieRules([])
const hide = (p: Person): Person => ({ ...p, givenName: '', surname: '', maidenName: '', patronymic: '', birthDate: '', birthYear: null, birthPlace: '', sex: 'U', avatarMediaId: null, avatarCrop: null, markers: [], hidden: true })

// An uploaded icon, or a Lucide icon outside the catalogue, is drawn as a tag until lib/print-marks.ts has loaded it.
const printMark = (k: MarkerKind): PrintMark => ({
  paths: iconPaths(markerIcon(isImageIcon(k.icon) ? 'tag' : k.icon)), ...colorOf(k.color),
  ...(isImageIcon(k.icon) ? { image: k.icon } : MARKER_ICONS[k.icon] ? {} : { icon: k.icon }),
})

const SAVED = 'folkbranch.print.settings'
const oneOf = <T extends string>(v: unknown, list: readonly T[]): T | undefined => (list.includes(v as T) ? (v as T) : undefined)
/** The last choices on this device; a key that is missing or no longer valid is left to its default. */
function readSaved() {
  try {
    const j = JSON.parse(localStorage.getItem(SAVED) ?? '{}') ?? {}
    return {
      mode: oneOf(j.mode, ['one', 'sheets', 'image'] as const), paper: oneOf(j.paper, [...Object.keys(PAPERS), 'custom'] as (Paper | 'custom')[]), sheet: oneOf(j.sheet, Object.keys(PAPERS) as Paper[]),
      namePt: SIZES.includes(j.namePt) ? (j.namePt as number) : undefined,
      placement: oneOf(j.placement, ['auto', 'left', 'right', 'top', 'bottom', 'corner', 'none'] as const), legendSize: oneOf(j.legendSize, ['small', 'medium', 'large'] as const),
      orientation: oneOf(j.orientation, ['auto', 'portrait', 'landscape'] as const), dpi: [150, 300, 600].includes(j.dpi) ? (j.dpi as number) : undefined, background: oneOf(j.background, ['white', 'paper', 'none'] as const),
      fileType: oneOf(j.fileType, ['pdf', 'svg'] as const), margin: oneOf(j.margin, ['narrow', 'normal', 'wide'] as const), titleBlock: typeof j.titleBlock === 'boolean' ? j.titleBlock : undefined,
      sheetLegend: oneOf(j.sheetLegend, ['every', 'first'] as const),
      custom: j.custom && Number.isFinite(j.custom.w) && Number.isFinite(j.custom.h) && (j.custom.unit === 'mm' || j.custom.unit === 'in') ? { w: j.custom.w as number, h: j.custom.h as number, unit: j.custom.unit as 'mm' | 'in' } : undefined,
    }
  } catch { return {} as Record<string, never> }
}

/** What is on the chart now, on paper: the reader sees the real size of the text before anything is printed. */
type Part = 'shown' | 'all' | Exclude<Scope, 'all'>

export function PrintDialog({ graph: shown, whole, family, focusId, onClose }: { graph: Graph; whole: Graph; family: Family; focusId: string | null; onClose: () => void }) {
  const { t, familyName, rootsBelow, canEdit, me, notify, lang } = useApp()
  const fmt = useDates()
  const [saved0] = useState(readSaved)
  const [mode, setMode] = useState<'one' | 'sheets' | 'image'>(saved0.mode ?? 'one')
  const [paper, setPaper] = useState<Paper | 'custom'>(saved0.paper ?? 'A3')
  const [sheet, setSheet] = useState<Paper>(saved0.sheet ?? 'A4')
  const [namePt, setNamePt] = useState(saved0.namePt ?? 8)
  const [hideLiving, setHideLiving] = useState(me.role !== 'owner')
  const [busy, setBusy] = useState<number | null>(null)
  // The genogram (markers and relationship lines) starts as the chart shows it; the legend starts at the left when the chart has anything to explain.
  const layers = useChartLayers()
  const [genogram, setGenogram] = useState(layers.markers)
  const saved = saved0
  const [placement, setPlacement] = useState<Placement>(saved.placement ?? 'auto')
  const [legendSize, setLegendSize] = useState<LegendSize>(saved.legendSize ?? 'small')
  const [orientation, setOrientation] = useState<Orientation>(saved.orientation ?? 'auto')
  const [dpi, setDpi] = useState<number>(saved.dpi ?? 300)
  const [background, setBackground] = useState<'white' | 'paper' | 'none'>(saved.background ?? 'paper')
  const [fileType, setFileType] = useState<'pdf' | 'svg'>(saved.fileType ?? 'pdf')
  const [margin, setMargin] = useState<MarginPreset>(saved.margin ?? 'normal')
  const [titleBlock, setTitleBlock] = useState<boolean>(saved.titleBlock ?? false)
  const [sheetLegend, setSheetLegend] = useState<'every' | 'first'>(saved.sheetLegend ?? 'every')
  const [custom, setCustom] = useState<{ w: number; h: number; unit: 'mm' | 'in' }>(saved.custom ?? { w: 250, h: 350, unit: 'mm' })
  const [fontsReady, setFontsReady] = useState(false)
  useEffect(() => { let live = true; loadPrintFonts().then(() => live && setFontsReady(true), () => undefined); return () => { live = false } }, [])
  useEffect(() => { try { localStorage.setItem(SAVED, JSON.stringify({ mode, paper, sheet, namePt, placement, legendSize, orientation, dpi, background, fileType, margin, titleBlock, sheetLegend, custom })) } catch { /* private window */ } }, [mode, paper, sheet, namePt, placement, legendSize, orientation, dpi, background, fileType, margin, titleBlock, sheetLegend, custom])
  // Which part of the family: what the chart shows now, all of it, or one person's branch.
  const [part, setPart] = useState<Part>('shown')
  const [rootId, setRootId] = useState(() => focusId ?? whole.persons[0]?.id ?? '')
  const people = useMemo(() => [...whole.persons].filter((p) => !p.hidden).sort((a, b) => compareNames(a, b)), [whole])
  const graph = useMemo(() => {
    if (part === 'shown') return shown
    if (part === 'all' || !rootId) return whole
    const keep = peopleInScope(family, part, rootId)
    return subgraph(whole, (id) => keep.has(id))
  }, [part, rootId, shown, whole, family])
  const root = whole.persons.find((p) => p.id === rootId)
  // A living person hidden on the cards is not named in the title, the caption or the file name either.
  const rootShown = root && !(hideLiving && (root.living || root.keepPrivate)) ? personName(root) : t('Living relative')
  const partName = part === 'shown' || part === 'all' || !root ? '' : `${t(({ ancestors: 'Ancestors', descendants: 'Descendants', near: 'Closest family' } as const)[part])}: ${rootShown}`

  const drawing = useMemo(() => ({ ...layers, markers: genogram }), [layers, genogram])
  const { byId: kinds, rows: kindRows } = useMarkerKinds()
  const words = useMarkerWords()
  const tieWords = useTieWords()
  // A file made with the living hidden is meant to be passed on: it carries only the markers a reader would see.
  const forReaders = useMemo(() => markerRules(kindRows), [kindRows])
  const persons = useMemo(() => new Map(graph.persons.map((p) => (hideLiving && (p.living || p.keepPrivate) ? hide(p) : hideLiving && p.markers?.length ? { ...p, markers: p.markers.filter((m) => shownToReaders(m, p, forReaders)) } : p)).map((p) => [p.id, p])), [graph, hideLiving, forReaders])
  const printed = useMemo(() => ({ ...graph, persons: [...persons.values()] }), [graph, persons])
  const familyLayout = useMemo(() => layoutFamily(printed, { rootsBelow, print: true }), [printed, rootsBelow])
  const { ties, tieLegend, layout } = useMemo(() => {
    const ties: PrintTie[] = []
    if (!drawing.markers || !drawing.ties || !whole.ties?.length) return { ties, layout: familyLayout }
    const known = new Map(whole.persons.map((p) => [p.id, p]))
    // Check the original records, not the anonymised cards. No curve or stub reveals an excluded endpoint.
    const unseen = new Set(whole.persons.filter((p) => p.hidden || p.living || p.keepPrivate).map((p) => p.id))
    const eligible = whole.ties.filter((tie) => {
      const kind = TIE_KINDS.get(tie.kind)
      return kind
        && (!hideLiving || tieShownToReaders(tie, unseen, known, TIE_READER_RULES))
    })
    const positions = layoutTies(familyLayout, eligible, TIE_KINDS, { print: true, knownPeople: known })
    const b = familyLayout.bounds
    let left = b.x, top = b.y, right = b.x + b.w, bottom = b.y + b.h
    for (const { strokes, fills, kind, box, stub } of positions) {
      const missing = stub && known.get(stub.missing)
      const stubLabel = missing && (missing.hidden ? t('Living relative') : personName(missing) || t('Untitled'))
      const stubAt = stub && { x: stub.at.x, y: stub.at.y - 11 }
      const extent = [...box] as typeof box
      if (stubAt) {
        extent[0] = Math.min(extent[0], stubAt.x - TIE_STUB_TEXT / 2 - 6)
        extent[2] = Math.max(extent[2], stubAt.x + TIE_STUB_TEXT / 2 + 6)
        extent[1] = Math.min(extent[1], stubAt.y - 14)
      }
      left = Math.min(left, extent[0]); top = Math.min(top, extent[1]); right = Math.max(right, extent[2]); bottom = Math.max(bottom, extent[3])
      ties.push({ strokes, fills, color: colorOf(kind.color).fg, box: extent, stubLabel, stubAt })
    }
    const items = tieLegendOf(positions).map(({ kind, direction, count }) => ({ ink: { ...tieSwatch(kind.line, direction), color: colorOf(kind.color).fg }, label: tieWords.label(kind), count }))
    const tieLegend: PrintTieLegend | undefined = items.length ? { title: t('Relationships'), items } : undefined
    return { ties, tieLegend, layout: { ...familyLayout, bounds: { x: left, y: top, w: right - left, h: bottom - top } } }
  }, [familyLayout, hideLiving, drawing, t, tieWords, whole])
  // The markers as the chart's layers show them, and their legend when it is on.
  const marks = useMemo((): PrintMarks => {
    const drawn = chartMarks([...persons.values()], kinds, drawing)
    const legend = legendOf(drawn)
    return {
      byPerson: new Map([...drawn].map(([id, list]) => { const shown = list.slice(0, MARKS_ON_CARD); return [id, { shown: shown.map(printMark), more: list.length - shown.length }] })),
      legend: legend.length ? { title: t('Genogram markers'), groups: legend.map((g) => ({ name: words.category(g.category), color: colorOf(g.color).fg, items: g.kinds.map(({ kind, cards }) => ({ mark: printMark(kind), label: words.label(kind), cards })) })) } : null,
    }
  }, [persons, kinds, drawing, words, t])
  const { x, y, w, h } = layout.bounds

  // The key: the chart's symbols that are on the page, then the markers and relationship lines that are drawn, in a word or two each, laid out once for the preview, the PDF and the picture.
  // The title block's date is the moment the dialog opened: a stable value, not a clock read on every render.
  const [openedAt] = useState(() => Date.now())
  const symbols = useMemo(() => usedSymbols({ persons: printed.persons, edges: familyLayout.edges, unions: familyLayout.unions }), [printed, familyLayout])
  const plain = ['man', 'woman', 'marriage', 'birth']
  const special = !!marks.legend || !!tieLegend || symbols.some((id) => !plain.includes(id))
  // A custom size is held to what a printer or a screen can use, in millimetres.
  const customMm = useMemo((): [number, number] => { const k = custom.unit === 'in' ? 25.4 : 1; const c = (v: number) => Math.min(CUSTOM_LIMITS.max, Math.max(CUSTOM_LIMITS.min, (Number.isFinite(v) ? v : CUSTOM_LIMITS.min) * k)); return [c(custom.w), c(custom.h)] }, [custom])
  const paperLike: PaperLike = mode === 'sheets' ? sheet : paper === 'custom' ? customMm : paper
  const paperName = mode === 'sheets' ? sheet : paper === 'custom' ? `${Math.round(customMm[0])}x${Math.round(customMm[1])}mm` : paper
  const block = useMemo(() => (titleBlock && mode === 'one' ? { name: partName ? `${familyName}. ${partName}` : familyName, meta: `${printed.persons.length} ${t('people')} · ${fmt.moment(openedAt)}`, scale: titleScale(paperLike) } : null), [titleBlock, mode, partName, familyName, printed, t, fmt, paperLike])
  const compute = (m: PrintMarks, want: Placement) => {
    const model = printLegendModel({
      symbolsTitle: t('Lines & symbols'), markers: m.legend?.groups ?? [], ties: tieLegend,
      symbols: symbols.map((id) => { const d = SYMBOLS.find((x) => x.id === id)!; return { label: t(d.short), shapes: swatchShapes(d.swatch) } }),
    })
    const obstacles = ties.flatMap((x) => (x.box ? [x.box] : []))
    const shown: Placement = want === 'auto' && !special ? 'none' : want
    const input = { layout, persons, model, legendSize, measure: measureLegendText, obstacles }
    return mode === 'image'
      ? { picture: planPicture({ ...input, placement: shown }), print: null, cornerFree: planPicture({ ...input, placement: 'corner' }).placement === 'corner' }
      : (() => { const r = planPrint({ ...input, paper: paperLike, mode, namePt, margin, title: block ? titleHeight(paperLike) : 0, placement: shown === 'corner' && mode === 'sheets' ? 'auto' : shown, orientation }); return { picture: null, print: r, cornerFree: mode === 'one' && r.cornerFree } })()
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const planned = useMemo(() => compute(marks, placement), [marks, placement, mode, paperLike, namePt, legendSize, orientation, margin, block, layout, persons, symbols, tieLegend, ties, t, fontsReady, special])
  const fallback = useMemo(() => planPrint({ layout, persons, model: null, paper: paperLike, mode: 'one', namePt, margin, title: block ? titleHeight(paperLike) : 0, placement: 'none', legendSize, orientation, measure: measureLegendText }).plan, [layout, persons, paperLike, namePt, legendSize, orientation, margin, block])
  const plan = planned.print?.plan ?? fallback
  const legend = planned.print ? planned.print.legend : planned.picture?.legend ?? null
  const quality = readability(plan.namePt)
  // Where the key and the page stand in the preview, in the chart's own units: the preview is the print.
  const view = useMemo(() => {
    const at = { x: x - 10, y: y - 10, r: x + w + 10, b: y + h + 10 }
    let legendAt: { x: number; y: number; unit: number } | null = null, page: { x: number; y: number; w: number; h: number } | null = null
    const grow = (bx: number, by: number, bw: number, bh: number) => { at.x = Math.min(at.x, bx); at.y = Math.min(at.y, by); at.r = Math.max(at.r, bx + bw); at.b = Math.max(at.b, by + bh) }
    if (planned.picture) {
      const pp = planned.picture
      if (pp.legend && pp.legendBox) legendAt = { x: x - pp.chartAt.x + pp.legendBox.x, y: y - pp.chartAt.y + pp.legendBox.y, unit: 1 }
      page = { x: x - pp.chartAt.x, y: y - pp.chartAt.y, w: pp.width, h: pp.height }
    } else if (planned.print && plan.sheets.length) {
      const s = plan.scale, x0 = Math.min(...plan.sheets.map((c) => c.x0)), y0 = Math.min(...plan.sheets.map((c) => c.y0))
      const box = planned.print.legendBox
      if (planned.print.legend && box) legendAt = { x: x0 + (box.x - plan.area.x) / s, y: y0 + (box.y - plan.area.y) / s, unit: 1 / s }
      if (mode === 'one') page = { x: x0 - plan.area.x / s, y: y0 - plan.area.y / s, w: plan.widthPt / s, h: plan.heightPt / s }
    }
    if (legendAt && legend) grow(legendAt.x, legendAt.y, legend.width * legendAt.unit, legend.height * legendAt.unit)
    if (page) grow(page.x, page.y, page.w, page.h)
    let title: { x: number; y: number } | null = null
    if (block && planned.print && plan.sheets.length) { const s0 = plan.scale, x0 = Math.min(...plan.sheets.map((c) => c.x0)), y0 = Math.min(...plan.sheets.map((c) => c.y0)); title = { x: x0 + (plan.marginPt - plan.area.x) / s0, y: y0 + (plan.marginPt - plan.area.y) / s0 } }
    return { x: at.x, y: at.y, w: at.r - at.x, h: at.b - at.y, legend: legendAt, page, title }
  }, [mode, legend, plan, planned, block, x, y, w, h])

  const save = async () => {
    setBusy(0)
    try {
      const [{ chartToPdf }, { readyMarks }] = await Promise.all([import('@/lib/print-chart'), import('@/lib/print-marks')])
      const readied = await readyMarks(marks)
      const next = compute(readied, placement)
      if (mode === 'one' && fileType === 'svg') {
        const { chartToSvg } = await import('@/lib/chart-svg')
        const svg = await chartToSvg({ layout, persons: printed.persons, plan: next.print?.plan ?? plan, title: partName ? `${familyName}. ${partName}` : familyName, hiddenLabel: t('Living relative'), marks: readied, ties, legend: next.print?.legend, legendBox: next.print?.legendBox, block, photos: layers.photos, dates: layers.dates, onProgress: (done, total) => setBusy(Math.round((done / Math.max(1, total)) * 100)) })
        const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
        const a = document.createElement('a')
        a.href = url
        a.download = `${familyName}-${paperName}.svg`
        a.click()
        setTimeout(() => URL.revokeObjectURL(url), 30_000)
        return
      }
      const bytes = await chartToPdf({
        layout, persons: printed.persons, plan: next.print?.plan ?? plan, legendOn: sheetLegend, block, title: partName ? `${familyName}. ${partName}` : familyName, hiddenLabel: t('Living relative'), marks: readied, ties, legend: next.print?.legend, legendBox: next.print?.legendBox, photos: layers.photos, dates: layers.dates,
        sheetLabel: (n, of, row, col) => `${familyName}. ${t('Page_sheet')} ${n} ${t('of')} ${of}, ${t('row')} ${row}, ${t('place')} ${col}`,
        onProgress: (done, total) => setBusy(Math.round((done / Math.max(1, total)) * 100)),
      })
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }))
      const a = document.createElement('a')
      a.href = url
      a.download = `${familyName}-${mode === 'one' ? paperName : `${sheet}-${plan.sheets.length}`}.pdf`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 30_000)
    } catch (e) {
      notify(`${t('Could not prepare the file')}: ${(e as Error).message}`)
    } finally {
      setBusy(null)
    }
  }
  // The picture's size in pixels, as the browser will make it.
  const pixels = imagePixels(planned.picture?.width ?? w, planned.picture?.height ?? h, dpi / 100)
  // A phone can hand the picture straight to a messenger; elsewhere it is downloaded.
  const canShare = typeof navigator !== 'undefined' && !!navigator.canShare?.({ files: [new File([''], 'x.png', { type: 'image/png' })] })
  const picture = async (share: boolean) => {
    setBusy(0)
    try {
      const [{ chartToPng }, { readyMarks }] = await Promise.all([import('@/lib/chart-image'), import('@/lib/print-marks')])
      const readied = await readyMarks(marks)
      const next = compute(readied, placement)
      const blob = await chartToPng({
        layout, persons: printed.persons, title: familyName, hiddenLabel: t('Living relative'), madeWith: t('Made with Folkbranch'), marks: readied, ties, plan: next.picture ?? undefined, wanted: dpi / 100, background, photos: layers.photos, dates: layers.dates,
        subtitle: [partName || t('Family tree'), `${printed.persons.length} ${t('people')}`, fmt.moment(Date.now())].join(' · '),
        onProgress: (done, total) => setBusy(Math.round((done / Math.max(1, total)) * 100)),
      })
      const file = new File([blob], `${partName ? `${familyName} - ${partName}` : familyName}.png`.replace(/[\\/:*?"<>|]/g, ''), { type: 'image/png' })
      if (share) {
        await navigator.share({ files: [file], title: familyName }).catch((e: Error) => { if (e.name !== 'AbortError') throw e })
        return
      }
      const url = URL.createObjectURL(file)
      const a = document.createElement('a')
      a.href = url
      a.download = file.name
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 30_000)
    } catch (e) {
      notify((e as Error).message === 'too-large' ? t('The chart is too large for one picture. Take one branch under “What to include”, or save a PDF.') : `${t('Could not make the picture')}: ${(e as Error).message}`)
    } finally {
      setBusy(null)
    }
  }
  const label = 'flex flex-col gap-1 text-xs text-ink-soft'
  return (
    <Dialog open onOpenChange={(o) => !o && busy === null && onClose()}>
      <DialogContent className="sm:max-w-4xl">
        <DialogTitle className="font-serif font-medium text-lg">{t('Print or picture')}</DialogTitle>
        <div className="flex flex-wrap items-end gap-2 text-sm">
          <label className="flex flex-col gap-1 text-xs text-ink-soft">{t('What to include')}
            <Select aria-label={t('What to include')} value={part} onChange={(v) => setPart(v as Part)} options={[
              { value: 'shown', label: t('As the chart shows it now') }, { value: 'all', label: t('The whole family_nominative') },
              { value: 'ancestors', label: t('A person\'s ancestors') }, { value: 'descendants', label: t('A person\'s descendants') }, { value: 'near', label: t('A person\'s close family') },
            ]} />
          </label>
          {part !== 'shown' && part !== 'all' && (
            <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs text-ink-soft">{t('Whose branch')}
              <Select aria-label={t('Whose branch')} value={rootId} onChange={setRootId} options={people.map((p) => ({ value: p.id, label: [personName(p) || t('Untitled'), lifeYearsShort(p)].filter(Boolean).join(', ') }))} />
            </label>
          )}
          <span className="pb-2 text-ink-soft">{printed.persons.length} {t('people')}</span>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_260px] gap-4 max-sm:grid-cols-1">
          <svg viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} role="img" aria-label={t('How the chart fits on paper')} className="w-full max-h-[50vh] rounded-lg border border-border bg-white" data-print="preview">
            {view.page && <rect x={view.page.x} y={view.page.y} width={view.page.w} height={view.page.h} fill={mode === 'image' ? (background === 'paper' ? '#fbf8f1' : background === 'white' ? '#fff' : 'none') : '#fff'} stroke="#d8d0be" strokeDasharray={mode === 'image' && background === 'none' ? `${w / 100} ${w / 150}` : undefined} strokeWidth={Math.max(1, w / 700)} data-print="page" />}
            {mode === 'one' && plan.sheets[0] && <rect data-print="area" x={plan.sheets[0].x0} y={plan.sheets[0].y0} width={plan.sheets[0].x1 - plan.sheets[0].x0} height={plan.sheets[0].y1 - plan.sheets[0].y0} fill="none" />}
            <g data-print="chart">
              {layout.edges.map((e) => <path key={e.id} d={e.path} fill="none" stroke="#948b7a" strokeWidth={Math.max(1, w / 500)} strokeDasharray={LINE_DASH[e.style]?.map((n) => n * Math.max(1, w / 500)).join(' ')} />)}
              {layout.unions.map((u) => <path key={u.id} d={u.path} fill="none" stroke="#948b7a" strokeWidth={Math.max(1, w / 500)} strokeDasharray={u.union.kind === 'civil' ? CIVIL_DASH.map((n) => n * Math.max(1, w / 500)).join(' ') : undefined} />)}
              {ties.map(({ strokes, fills, color }, i) => <g key={i}>
                {strokes.map(({ d, dash, width }, j) => <path key={j} d={d} fill="none" stroke={color} strokeWidth={Math.max(width, w / 600)} strokeDasharray={dash?.join(' ')} />)}
                {fills.map((d, j) => <path key={j} d={d} fill={color} />)}
              </g>)}
              {[...layout.cards.values()].map((c) => <rect key={c.id} x={c.x - 40} y={c.y} width={80} height={CARD_H - 30} rx={8} fill="#e7dfcd" />)}
            </g>
            {block && view.title && <g data-print="title" fontFamily="'FB Serif', Georgia, serif" fill="#2a2620"><text x={view.title.x} y={view.title.y + TITLE_PT * block.scale / plan.scale} fontSize={TITLE_PT * block.scale / plan.scale} fontWeight={600}>{block.name}</text><text x={view.title.x} y={view.title.y + (TITLE_PT * block.scale * 1.25 + META_PT * block.scale * 1.2) / plan.scale} fontSize={META_PT * block.scale / plan.scale} fill="#5c564a" fontFamily="'FB Sans', system-ui, sans-serif">{block.meta}</text></g>}
            {legend && view.legend && <LegendSvg legend={legend} x={view.legend.x} y={view.legend.y} unit={view.legend.unit} />}
            {mode === 'sheets' && plan.sheets.map((s) => <rect key={`${s.row}.${s.col}`} x={s.x0} y={s.y0} width={s.x1 - s.x0} height={s.y1 - s.y0} fill="none" stroke="#a4502e" strokeDasharray={`${w / 100} ${w / 150}`} strokeWidth={Math.max(1, w / 400)} />)}
          </svg>
          <div className="flex flex-col gap-3 text-sm">
            <div role="radiogroup" aria-label={t('How to save')} className="flex flex-col gap-1">
              <label className="flex items-center gap-2"><Radio name="print-mode" checked={mode === 'one'} onChange={() => setMode('one')} /> {t('On one sheet')}</label>
              <label className="flex items-center gap-2"><Radio name="print-mode" checked={mode === 'sheets'} onChange={() => setMode('sheets')} /> {t('Tape sheets together')}</label>
              <label className="flex items-center gap-2"><Radio name="print-mode" checked={mode === 'image'} onChange={() => setMode('image')} /> {t('A picture to send')}</label>
            </div>
            {mode === 'image' ? (
              <p className="text-ink-soft">{t('One PNG picture, as large as the chart: send it in a messenger, open and zoom it on a phone. For a page of a given paper size, save a PDF or an SVG.')}</p>
            ) : mode === 'one' ? (
              <>
                <label className={label}>{t('File type')}
                  <Select aria-label={t('File type')} value={fileType} onChange={(v) => setFileType(v as 'pdf' | 'svg')} options={[{ value: 'pdf', label: 'PDF' }, { value: 'svg', label: 'SVG' }]} />
                </label>
                <label className={label}>{t('Paper')}
                  <Select aria-label={t('Paper')} value={paper} onChange={(v) => setPaper(v as Paper | 'custom')} options={[...(Object.keys(PAPERS) as Paper[]).map((p) => ({ value: p, label: `${p}, ${PAPERS[p][0]} × ${PAPERS[p][1]} ${t('mm')}` })), { value: 'custom', label: t('Custom size') }]} />
                </label>
                {paper === 'custom' && (
                  <div className="flex flex-col gap-1 text-xs text-ink-soft" data-print="custom">
                    <div className="flex items-center gap-1.5">
                      <Input type="number" inputMode="decimal" aria-label={t('Width')} className="min-w-0 flex-1" value={String(custom.w)} min={custom.unit === 'in' ? CUSTOM_LIMITS.min / 25.4 : CUSTOM_LIMITS.min} max={custom.unit === 'in' ? CUSTOM_LIMITS.max / 25.4 : CUSTOM_LIMITS.max} onChange={(e) => setCustom({ ...custom, w: Number(e.target.value) })} />
                      <span>×</span>
                      <Input type="number" inputMode="decimal" aria-label={t('Height')} className="min-w-0 flex-1" value={String(custom.h)} min={custom.unit === 'in' ? CUSTOM_LIMITS.min / 25.4 : CUSTOM_LIMITS.min} max={custom.unit === 'in' ? CUSTOM_LIMITS.max / 25.4 : CUSTOM_LIMITS.max} onChange={(e) => setCustom({ ...custom, h: Number(e.target.value) })} />
                      <Select aria-label={t('Unit')} className="w-20 flex-none" value={custom.unit} onChange={(v) => { const u = v as 'mm' | 'in'; if (u !== custom.unit) setCustom({ w: u === 'in' ? +(custom.w / 25.4).toFixed(2) : Math.round(custom.w * 25.4), h: u === 'in' ? +(custom.h / 25.4).toFixed(2) : Math.round(custom.h * 25.4), unit: u }) }} options={[{ value: 'mm', label: t('mm') }, { value: 'in', label: t('in') }]} />
                    </div>
                    <span data-print="aspect">{Math.round(customMm[0])} × {Math.round(customMm[1])} {t('mm')} · 1 : {(Math.max(...customMm) / Math.min(...customMm)).toFixed(2)}{custom.w * (custom.unit === 'in' ? 25.4 : 1) < CUSTOM_LIMITS.min || custom.h * (custom.unit === 'in' ? 25.4 : 1) < CUSTOM_LIMITS.min || custom.w * (custom.unit === 'in' ? 25.4 : 1) > CUSTOM_LIMITS.max || custom.h * (custom.unit === 'in' ? 25.4 : 1) > CUSTOM_LIMITS.max ? ` · ${translate(lang, 'Sizes from {min} to {max} mm are used.', { min: CUSTOM_LIMITS.min, max: CUSTOM_LIMITS.max })}` : ''}</span>
                  </div>
                )}
              </>
            ) : (
              <>
                <label className={label}>{t('Paper')}
                  <Select aria-label={t('Paper')} value={sheet} onChange={(v) => setSheet(v as Paper)} options={(['A4', 'A3', 'Letter', 'Tabloid'] as Paper[]).map((p) => ({ value: p, label: p }))} />
                </label>
                <label className={label}>{t('Name size')}
                  <Select aria-label={t('Name size')} value={String(namePt)} onChange={(v) => setNamePt(Number(v))} options={SIZES.map((n) => ({ value: String(n), label: `${n} ${t('pt')}` }))} />
                </label>
              </>
            )}
            {mode !== 'image' && (
              <label className={label}>{t('Orientation')}
                <Select aria-label={t('Orientation')} value={orientation} onChange={(v) => setOrientation(v as Orientation)} options={[{ value: 'auto', label: t('Automatic') }, { value: 'portrait', label: t('Portrait') }, { value: 'landscape', label: t('Landscape') }]} />
              </label>
            )}
            {mode !== 'image' && (
              <label className={label}>{t('Margins')}
                <Select aria-label={t('Margins')} value={margin} onChange={(v) => setMargin(v as MarginPreset)} options={[{ value: 'narrow', label: `${t('Narrow')}, ${MARGIN_PRESETS.narrow} ${t('mm')}` }, { value: 'normal', label: `${t('Normal')}, 10 ${t('mm')}` }, { value: 'wide', label: `${t('Wide')}, ${MARGIN_PRESETS.wide} ${t('mm')}` }]} />
              </label>
            )}
            {mode === 'one' && <label className="flex items-start gap-2"><Checkbox className="mt-1" checked={titleBlock} onChange={(e) => setTitleBlock(e.target.checked)} /> {t('Title block: family, people, date')}</label>}
            <label className={label}>{t('Legend_panel')}
              <Select aria-label={t('Legend_panel')} value={placement === 'corner' && !planned.cornerFree ? 'auto' : placement} onChange={(v) => setPlacement(v as Placement)} options={[
                { value: 'auto', label: <span className="flex items-center gap-2"><WandSparkles size={14} /> {t('Automatic')}</span> },
                { value: 'left', label: <span className="flex items-center gap-2"><PanelLeft size={14} /> {t('Left')}</span> },
                { value: 'right', label: <span className="flex items-center gap-2"><PanelRight size={14} /> {t('Right')}</span> },
                { value: 'top', label: <span className="flex items-center gap-2"><PanelTop size={14} /> {t('Top')}</span> },
                { value: 'bottom', label: <span className="flex items-center gap-2"><PanelBottom size={14} /> {t('Bottom')}</span> },
                { value: 'corner', label: <span className="flex items-center gap-2"><PictureInPicture2 size={14} /> {t('In a free corner')}</span>, disabled: !planned.cornerFree },
                { value: 'none', label: <span className="flex items-center gap-2"><Ban size={14} /> {t('No legend')}</span> },
              ]} />
            </label>
            {mode === 'sheets' && placement !== 'none' && (
              <label className={label}>{t('Legend on the sheets')}
                <Select aria-label={t('Legend on the sheets')} value={sheetLegend} onChange={(v) => setSheetLegend(v as 'every' | 'first')} options={[{ value: 'every', label: t('Repeated on every sheet') }, { value: 'first', label: t('On the first sheet only') }]} />
              </label>
            )}
            {placement !== 'none' && (
              <label className={label}>{t('Legend size')}
                <Select aria-label={t('Legend size')} value={legendSize} onChange={(v) => setLegendSize(v as LegendSize)} options={[{ value: 'small', label: t('Small') }, { value: 'medium', label: t('Medium') }, { value: 'large', label: t('Large') }]} />
              </label>
            )}
            {mode === 'image' && (
              <>
                <label className={label}>{t('Resolution')}
                  <Select aria-label={t('Resolution')} value={String(dpi)} onChange={(v) => setDpi(Number(v))} options={[150, 300, 600].map((n) => ({ value: String(n), label: `${n} ${t('dpi')}` }))} />
                </label>
                <label className={label}>{t('Background')}
                  <Select aria-label={t('Background')} value={background} onChange={(v) => setBackground(v as 'white' | 'paper' | 'none')} options={[{ value: 'white', label: t('White') }, { value: 'paper', label: t('Paper tone') }, { value: 'none', label: t('Transparent') }]} />
                </label>
              </>
            )}
            <label className="flex items-start gap-2"><Checkbox className="mt-1" checked={genogram} onChange={(e) => setGenogram(e.target.checked)} /> {t('Genogram: markers and relationship lines')}</label>
            {planned.print?.squeezed && <p className="text-rust">{t('The legend is long, so its text is small.')}</p>}
            {canEdit && <label className="flex items-start gap-2"><Checkbox className="mt-1" checked={hideLiving} onChange={(e) => setHideLiving(e.target.checked)} /> {t('Hide living relatives')}</label>}
            {mode === 'image' ? (
              <div role="status" className="rounded-lg bg-muted p-2">
                <p>{t('Size')}: <b>{pixels.w.toLocaleString(lang)} × {pixels.h.toLocaleString(lang)} {t('px')}</b></p>
                {pixels.lowered && <p className="text-rust">{part === 'shown' || part === 'all' ? t('The family is large, so the picture is smaller. Take one branch above, under “What to include”.') : t('The branch is large, so the picture is smaller. For larger names take a smaller branch, or save a PDF.')}</p>}
              </div>
            ) : (
            <div role="status" className="rounded-lg bg-muted p-2">
              <p>{t('Names on paper')}: <b>{plan.namePt.toFixed(1)} {t('pt')}</b></p>
              {mode === 'sheets' && <p>{t('Sheets')}: <b>{plan.sheets.length}</b></p>}
              {quality === 'tiny' && <p className="text-destructive">{t('Too small to read. Take larger paper or print one branch.')}</p>}
              {quality === 'small' && <p className="text-rust">{t('Rather small, but readable up close.')}</p>}
              {plan.cutsCard && <p className="text-destructive">{t('At this size some cards are cut between sheets. Choose another size.')}</p>}
            </div>
            )}
            {mode === 'image' ? (
              <div className="flex flex-wrap gap-2">
                <button className="bar-btn on" disabled={busy !== null || !printed.persons.length} onClick={() => void picture(false)}><Download size={14} /> {busy === null ? t('Download the picture') : `${t('Making the picture')}: ${busy}%`}</button>
                {canShare && <button className="bar-btn" disabled={busy !== null || !printed.persons.length} onClick={() => void picture(true)}><Share2 size={14} /> {t('Send')}</button>}
              </div>
            ) : (
              <button className="bar-btn on self-start" disabled={busy !== null || !printed.persons.length} onClick={save}><Download size={14} /> {busy === null ? (mode === 'one' && fileType === 'svg' ? t('Download SVG') : t('Download PDF')) : `${t('Preparing the file')}: ${busy}%`}</button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
