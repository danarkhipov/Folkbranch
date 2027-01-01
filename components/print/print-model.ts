'use client'
import { useEffect, useMemo, useState } from 'react'
import { useApp, useDates } from '@/lib/client'
import { layoutFamily, withBirthRanges } from '@/lib/graph/layout'
import { may } from '@/lib/access/policy'
import { isPrivate } from '@/lib/life'
import { useChartStyle } from '../chart-style'
import { CUSTOM_LIMITS, PAPERS, readability, type MarginPreset, type Paper, type PaperLike } from '@/lib/graph/print-plan'
import { personName, type Graph, type Person } from '@/lib/types'
import { SYMBOLS, swatchShapes, symbolInStyle, usedSymbols } from '@/lib/legend-symbols'
import { printLegendModel } from '@/lib/legend-layout'
import { planPicture, planPrint, titleHeight, titleScale, type LegendSize, type Orientation, type Placement } from '@/lib/print-legend'
import { loadPrintFonts, measureLegendText } from '@/lib/print-fonts'
import { translate } from '@/lib/i18n'
import { useChartLayers, useHideLiving } from '@/lib/chart-layers'
import { chartMarks, colorOf, legendOf, markerRules, MARKS_ON_CARD, shownToReaders, type MarkerKind } from '@/lib/genogram'
import { iconPaths } from '@/lib/genogram-paths'
import { TIE_STUB_TEXT, type PrintMark, type PrintMarks, type PrintTie, type PrintTieLegend } from '@/lib/chart-style'
import { tieKinds, tieRules, tieShownToReaders } from '@/lib/genogram-ties'
import { layoutTies, tieLegendOf, tieSwatch } from '@/lib/graph/ties'
import { useMarkerKinds, useMarkerWords } from '../use-marker-kinds'
import { useTieWords } from '../tie-controls'
import { MARKER_ICONS, markerIcon } from '../genogram-icons'
import { isImageIcon } from '@/lib/marker-image'
export const SIZES = [7, 8, 9, 10, 12]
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
      orientation: oneOf(j.orientation, ['auto', 'portrait', 'landscape'] as const), dpi: [150, 300, 600].includes(j.dpi) ? (j.dpi as number) : undefined, background: oneOf(j.background, ['white', 'paper', 'none', 'color'] as const), backgroundColor: /^#[0-9a-f]{6}$/i.test(j.backgroundColor) ? j.backgroundColor as string : undefined, texture: oneOf(j.texture, ['none', 'linen', 'speckle'] as const), encodeQuality: [65, 80, 92].includes(j.encodeQuality) ? j.encodeQuality as number : undefined, imageType: oneOf(j.imageType, ['png', 'jpeg', 'webp'] as const),
      fileType: oneOf(j.fileType, ['pdf', 'svg'] as const), margin: oneOf(j.margin, ['narrow', 'normal', 'wide'] as const), titleBlock: typeof j.titleBlock === 'boolean' ? j.titleBlock : undefined, ground: j.ground === true,
      sheetLegend: oneOf(j.sheetLegend, ['every', 'first'] as const),
      custom: j.custom && Number.isFinite(j.custom.w) && Number.isFinite(j.custom.h) && (j.custom.unit === 'mm' || j.custom.unit === 'in') ? { w: j.custom.w as number, h: j.custom.h as number, unit: j.custom.unit as 'mm' | 'in' } : undefined,
    }
  } catch { return {} as Record<string, never> }
}
/** Room above the first row for the markers at a portrait's shoulder, in the chart's units. */
const TOP_AIR = 16

const PRINT_DEFAULTS = {
  mode: 'one', paper: 'A3', sheet: 'A4', namePt: 8,
  placement: 'auto', legendSize: 'small', orientation: 'auto', dpi: 300,
  background: 'paper', backgroundColor: '#fbf8f1', texture: 'none', imageType: 'png',
  encodeQuality: 80, fileType: 'pdf', margin: 'normal', titleBlock: false,
  ground: false, sheetLegend: 'every', custom: { w: 250, h: 350, unit: 'mm' },
} as const

export function usePrintOptions() {
  const [saved] = useState(readSaved)
  const [mode, setMode] = useState<'one' | 'sheets' | 'image'>(saved.mode ?? PRINT_DEFAULTS.mode)
  const [paper, setPaper] = useState<Paper | 'custom'>(saved.paper ?? PRINT_DEFAULTS.paper)
  const [sheet, setSheet] = useState<Paper>(saved.sheet ?? PRINT_DEFAULTS.sheet)
  const [namePt, setNamePt] = useState(saved.namePt ?? PRINT_DEFAULTS.namePt)
  const { me } = useApp()
  const [hiddenOnScreen] = useHideLiving()
  // Showing somebody on screen never opts a restricted editor into printing them.
  const [hideLiving, setHideLiving] = useState(hiddenOnScreen || !may(me, 'archive.download'))
  // The genogram (markers and relationship lines) starts as the chart shows it; the legend starts at the left when the chart has anything to explain.
  const layers = useChartLayers()
  const [genogram, setGenogram] = useState(layers.markers)
  const [placement, setPlacement] = useState<Placement>(saved.placement ?? PRINT_DEFAULTS.placement)
  const [legendSize, setLegendSize] = useState<LegendSize>(saved.legendSize ?? PRINT_DEFAULTS.legendSize)
  const [orientation, setOrientation] = useState<Orientation>(saved.orientation ?? PRINT_DEFAULTS.orientation)
  const [dpi, setDpi] = useState<number>(saved.dpi ?? PRINT_DEFAULTS.dpi)
  const [background, setBackground] = useState<'white' | 'paper' | 'none' | 'color'>(saved.background ?? PRINT_DEFAULTS.background)
  const [backgroundColor, setBackgroundColor] = useState(saved.backgroundColor ?? PRINT_DEFAULTS.backgroundColor)
  const [texture, setTexture] = useState<'none' | 'linen' | 'speckle'>(saved.texture ?? PRINT_DEFAULTS.texture)
  const [imageType, setImageType] = useState<'png' | 'jpeg' | 'webp'>(saved.imageType ?? PRINT_DEFAULTS.imageType)
  const [encodeQuality, setEncodeQuality] = useState(saved.encodeQuality ?? PRINT_DEFAULTS.encodeQuality)
  const [fileType, setFileType] = useState<'pdf' | 'svg'>(saved.fileType ?? PRINT_DEFAULTS.fileType)
  const [margin, setMargin] = useState<MarginPreset>(saved.margin ?? PRINT_DEFAULTS.margin)
  const [titleBlock, setTitleBlock] = useState<boolean>(saved.titleBlock ?? PRINT_DEFAULTS.titleBlock)
  // The archive's own paper on a printed page: asked for, as it takes a lot of ink.
  const [ground, setGround] = useState<boolean>(saved.ground ?? PRINT_DEFAULTS.ground)
  const [sheetLegend, setSheetLegend] = useState<'every' | 'first'>(saved.sheetLegend ?? PRINT_DEFAULTS.sheetLegend)
  const [custom, setCustom] = useState<{ w: number; h: number; unit: 'mm' | 'in' }>(saved.custom ?? PRINT_DEFAULTS.custom)
  useEffect(() => { try { localStorage.setItem(SAVED, JSON.stringify({ ground, mode, paper, sheet, namePt, placement, legendSize, orientation, dpi, background, backgroundColor, texture, imageType, encodeQuality, fileType, margin, titleBlock, sheetLegend, custom })) } catch { /* private window */ } }, [ground, mode, paper, sheet, namePt, placement, legendSize, orientation, dpi, background, backgroundColor, texture, imageType, encodeQuality, fileType, margin, titleBlock, sheetLegend, custom])
  // Restore the presentation only. Keep the chosen branch, genogram and privacy intact.
  const resetFormat = () => {
    setMode(PRINT_DEFAULTS.mode); setPaper(PRINT_DEFAULTS.paper); setSheet(PRINT_DEFAULTS.sheet)
    setNamePt(PRINT_DEFAULTS.namePt); setPlacement(PRINT_DEFAULTS.placement); setLegendSize(PRINT_DEFAULTS.legendSize)
    setOrientation(PRINT_DEFAULTS.orientation); setDpi(PRINT_DEFAULTS.dpi); setBackground(PRINT_DEFAULTS.background)
    setBackgroundColor(PRINT_DEFAULTS.backgroundColor); setTexture(PRINT_DEFAULTS.texture); setImageType(PRINT_DEFAULTS.imageType)
    setEncodeQuality(PRINT_DEFAULTS.encodeQuality); setFileType(PRINT_DEFAULTS.fileType); setMargin(PRINT_DEFAULTS.margin)
    setTitleBlock(PRINT_DEFAULTS.titleBlock); setGround(PRINT_DEFAULTS.ground); setSheetLegend(PRINT_DEFAULTS.sheetLegend)
    setCustom(PRINT_DEFAULTS.custom)
  }
  return { resetFormat, mode, setMode, paper, setPaper, sheet, setSheet, namePt, setNamePt, hideLiving, setHideLiving, genogram, setGenogram, placement, setPlacement, legendSize, setLegendSize, orientation, setOrientation, dpi, setDpi, background, setBackground, backgroundColor, setBackgroundColor, texture, setTexture, imageType, setImageType, encodeQuality, setEncodeQuality, fileType, setFileType, margin, setMargin, titleBlock, setTitleBlock, ground, setGround, sheetLegend, setSheetLegend, custom, setCustom, layers }
}

export function usePrintModel(graph: Graph, whole: Graph, partName: string, options: ReturnType<typeof usePrintOptions>) {
  const { t, lang, rootsBelow, familyName } = useApp()
  const fmt = useDates()
  const { mode, paper, sheet, namePt, hideLiving, genogram, placement, legendSize, orientation, margin, titleBlock, ground, custom, layers } = options
  const [fontsReady, setFontsReady] = useState(false)
  useEffect(() => { let live = true; loadPrintFonts().then(() => live && setFontsReady(true), () => undefined); return () => { live = false } }, [])
  const drawing = useMemo(() => ({ ...layers, markers: genogram }), [layers, genogram])
  const { byId: kinds, rows: kindRows } = useMarkerKinds()
  const words = useMarkerWords()
  const tieWords = useTieWords()
  // A file made with the living hidden is meant to be passed on: it carries only the markers a reader would see.
  const forReaders = useMemo(() => markerRules(kindRows), [kindRows])
  const persons = useMemo(() => new Map(graph.persons.map((p) => (hideLiving && isPrivate(p) ? hide(p) : hideLiving && p.markers?.length ? { ...p, markers: p.markers.filter((m) => shownToReaders(m, p, forReaders)) } : p)).map((p) => [p.id, p])), [graph, hideLiving, forReaders])
  const printed = useMemo(() => ({ ...graph, persons: [...persons.values()] }), [graph, persons])
  const chartStyle = useChartStyle()
  const pageSheet = ground ? chartStyle.sheet : undefined
  // A picture is on the tone of the chart's paper anyway; its grain makes the file three times as heavy, so it is asked for too.
  const pictureSheet = useMemo(() => (ground || !chartStyle.sheet ? chartStyle.sheet : { ...chartStyle.sheet, tile: undefined }), [ground, chartStyle])
  const familyLayout = useMemo(() => layoutFamily(printed, { rootsBelow, print: true, style: chartStyle }), [printed, rootsBelow, chartStyle])
  const { ties, tieLegend, layout: tight } = useMemo(() => {
    const ties: PrintTie[] = []
    if (!drawing.markers || !drawing.ties || !whole.ties?.length) return { ties, layout: familyLayout }
    const known = new Map(whole.persons.map((p) => [p.id, p]))
    // Check the original records, not the anonymised cards. No curve or stub reveals an excluded endpoint.
    const unseen = new Set(whole.persons.filter((p) => p.hidden || isPrivate(p)).map((p) => p.id))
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
  const layout = useMemo(() => {
    const padded = { ...tight, bounds: { ...tight.bounds, y: tight.bounds.y - TOP_AIR, h: tight.bounds.h + TOP_AIR } }
    return layers.rowYears ? withBirthRanges(padded, persons) : padded
  }, [tight, layers.rowYears, persons])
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
  const counted = translate(lang, '{count} people', { count: printed.persons.length })

  // The key: the chart's symbols that are on the page, then the markers and relationship lines that are drawn, in a word or two each, laid out once for the preview, the PDF and the picture.
  // The title block's date is the moment the dialog opened: a stable value, not a clock read on every render.
  const [openedAt] = useState(() => Date.now())
  const symbols = useMemo(() => usedSymbols({ persons: printed.persons, edges: familyLayout.edges, unions: familyLayout.unions }).filter((id) => symbolInStyle(id, familyLayout.style)), [printed, familyLayout])
  const plain = ['man', 'woman', 'marriage', 'birth']
  const special = !!marks.legend || !!tieLegend || symbols.some((id) => !plain.includes(id))
  // A custom size is held to what a printer or a screen can use, in millimetres.
  const customMm = useMemo((): [number, number] => { const k = custom.unit === 'in' ? 25.4 : 1; const c = (v: number) => Math.min(CUSTOM_LIMITS.max, Math.max(CUSTOM_LIMITS.min, (Number.isFinite(v) ? v : CUSTOM_LIMITS.min) * k)); return [c(custom.w), c(custom.h)] }, [custom])
  const paperLike: PaperLike = mode === 'sheets' ? sheet : paper === 'custom' ? customMm : paper
  const paperName = mode === 'sheets' ? sheet : paper === 'custom' ? `${Math.round(customMm[0])}x${Math.round(customMm[1])}mm` : paper
  const block = useMemo(() => (titleBlock && mode === 'one' ? { name: partName ? `${familyName}. ${partName}` : familyName, meta: `${counted} · ${fmt.moment(openedAt)}`, scale: titleScale(paperLike) } : null), [titleBlock, mode, partName, familyName, counted, fmt, openedAt, paperLike])
  const compute = (m: PrintMarks, want: Placement) => {
    const model = printLegendModel({
      symbolsTitle: t('Lines & symbols'), markers: m.legend?.groups ?? [], ties: tieLegend,
      symbols: symbols.map((id) => { const d = SYMBOLS.find((x) => x.id === id)!; return { label: t(d.short), shapes: swatchShapes(d.swatch, chartStyle.colors) } }),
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
  return { openedAt, printed, familyLayout, chartStyle, pageSheet, pictureSheet, ties, tieLegend, layout, marks, x, y, w, h, counted, symbols, special, customMm, paperLike, paperName, block, compute, planned, plan, legend, quality }
}
