'use client'
import { CloseButton } from '@/components/ui/icon-button'
import { ACTIONS } from '@/components/ui/actions'
import { CheckRow } from '@/components/ui/checkbox'
import { useMemo, useState } from 'react'
import { Ban, PanelBottom, PanelLeft, PanelRight, PanelTop, PictureInPicture2, WandSparkles } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { useApp, useDates } from '@/lib/client'
import { CARD_H } from '@/lib/graph/layout'
import { CUSTOM_LIMITS, MARGIN_PRESETS, PAPERS, type MarginPreset, type Paper } from '@/lib/graph/print-plan'
import { compareNames, lifeYearsShort, personName, type Graph } from '@/lib/types'
import type { Family } from '@/lib/kinship'
import { peopleInScope, subgraph, type Scope } from '@/lib/graph/select'
import { imagePixels } from '@/lib/chart-image'
import { CIVIL_DASH, LINE_DASH } from '@/lib/legend-symbols'
import { META_PT, TITLE_PT, type LegendSize, type Orientation, type Placement } from '@/lib/print-legend'
import { LegendSvg } from './legend-svg'
import { Select } from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import { translate } from '@/lib/i18n'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { saveBlob } from '@/lib/util/download'

import { usePrintModel, usePrintOptions, SIZES } from './print-model'
import { loadRenderJobs } from '@/lib/export/render'
import { importRetry } from '@/lib/import-retry'

const loadChartExport = () => importRetry(() => Promise.all([import('@/lib/export/chart'), import('@/lib/print-marks')]))

type Part = 'shown' | 'all' | Exclude<Scope, 'all'>

export function PrintDialog({ graph: shown, whole, family, focusId, onClose }: { graph: Graph; whole: Graph; family: Family; focusId: string | null; onClose: () => void }) {
  const { t, familyName, canEdit, notify, lang } = useApp()
  const fmt = useDates()
  const [busy, setBusy] = useState<number | null>(null)
  const options = usePrintOptions()
  const { mode, setMode, paper, setPaper, sheet, setSheet, namePt, setNamePt, hideLiving, setHideLiving, genogram, setGenogram, placement, setPlacement, legendSize, setLegendSize, orientation, setOrientation, dpi, setDpi, background, setBackground, fileType, setFileType, margin, setMargin, titleBlock, setTitleBlock, sheetLegend, setSheetLegend, custom, setCustom, layers } = options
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
  const rootShown = root && !root.hidden && !(hideLiving && (root.living || root.keepPrivate)) ? personName(root) : t('Living relative')
  const partName = part === 'shown' || part === 'all' || !root ? '' : `${({ ancestors: t('Ancestors'), descendants: t('Descendants'), near: t('Closest family') } as const)[part]}: ${rootShown}`
  const { printed, ties, layout, marks, x, y, w, h, customMm, paperName, block, compute, planned, plan, legend, quality } = usePrintModel(graph, whole, partName, options)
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

  const sheetLabels = (sheets: typeof plan) => sheets.sheets.map((one, i) => `${familyName}. ${t('Page_sheet')} ${i + 1} ${t('of')} ${sheets.sheets.length}, ${t('row')} ${one.row + 1}, ${t('place')} ${one.col + 1}`)
  const progress = () => ({
    signal: new AbortController().signal,
    onPhase: (_phase: string, done = 0, total = 1) => setBusy(Math.round(done / Math.max(1, total) * 100)),
  })
  const save = async () => {
    setBusy(0)
    try {
      const [{ exportChart }, { readyMarks }] = await loadChartExport()
      const readied = await readyMarks(marks)
      const next = compute(readied, placement)
      const svg = mode === 'one' && fileType === 'svg'
      const title = partName ? `${familyName}. ${partName}` : familyName
      const sheets = next.print?.plan ?? plan
      const common = { layout, persons: printed.persons, plan: sheets, title, hiddenLabel: t('Living relative'), marks: readied, ties, legend: next.print?.legend, legendBox: next.print?.legendBox, block, dates: layers.dates }
      const { blob } = await exportChart(svg ? { kind: 'svg', input: common } : {
        kind: 'pdf', input: { ...common, legendOn: sheetLegend },
        sheetLabels: sheetLabels(sheets),
      }, { photos: layers.photos, ...progress() })
      const name = svg ? `${familyName}-${paperName}.svg` : `${familyName}-${mode === 'one' ? paperName : `${sheet}-${sheets.sheets.length}`}.pdf`
      saveBlob(blob, name)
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
      const [{ exportChart }, { readyMarks }] = await loadChartExport()
      const readied = await readyMarks(marks)
      const next = compute(readied, placement)
      const { blob } = await exportChart({ kind: 'picture', input: {
        layout, persons: printed.persons, title: familyName, hiddenLabel: t('Living relative'), madeWith: t('Made with Folkbranch'), marks: readied, ties, plan: next.picture ?? undefined, wanted: dpi / 100, background, dates: layers.dates,
        subtitle: [partName || t('Family tree'), `${printed.persons.length} ${t('people')}`, fmt.moment(Date.now())].join(' · '),
      } }, { photos: layers.photos, ...progress() })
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
  return (
    <Dialog open onOpenChange={(o) => !o && busy === null && onClose()}>
      <DialogContent showCloseButton={false} aria-describedby={undefined} data-print="dialog" className="flex h-[calc(var(--app-h)-1rem)] max-w-[calc(var(--app-w)-1rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(1280px,calc(var(--app-w)-1rem))]">
        <div className="flex flex-none items-center gap-2 border-b border-border py-1.5 pl-4 pr-2">
          <DialogTitle className="min-w-0 flex-1 font-serif font-medium text-lg">{t('Print or picture')}</DialogTitle>
          <CloseButton disabled={busy !== null} onClick={onClose} />
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          <div className="flex flex-wrap items-end gap-2 text-sm">
            <Field label={t('What to include')}>
              <Select aria-label={t('What to include')} value={part} onChange={(v) => setPart(v as Part)} options={[
                { value: 'shown', label: t('As the chart shows it now') }, { value: 'all', label: t('The whole family_nominative') },
                { value: 'ancestors', label: t('A person\'s ancestors') }, { value: 'descendants', label: t('A person\'s descendants') }, { value: 'near', label: t('A person\'s close family') },
              ]} />
            </Field>
            {part !== 'shown' && part !== 'all' && (
              <Field label={t('Whose branch')} className="flex-1">
                <Select aria-label={t('Whose branch')} value={rootId} onChange={setRootId} options={people.map((p) => ({ value: p.id, label: [personName(p) || t('Untitled'), lifeYearsShort(p)].filter(Boolean).join(', ') }))} />
              </Field>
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
                <CheckRow kind="radio" name="print-mode" checked={mode === 'one'} onChange={() => setMode('one')} label={t('On one sheet')} />
                <CheckRow kind="radio" name="print-mode" checked={mode === 'sheets'} onChange={() => setMode('sheets')} label={t('Tape sheets together')} />
                <CheckRow kind="radio" name="print-mode" checked={mode === 'image'} onChange={() => setMode('image')} label={t('A picture to send')} />
              </div>
              {mode === 'image' ? (
                <p className="text-ink-soft">{t('One PNG picture, as large as the chart: send it in a messenger, open and zoom it on a phone. For a page of a given paper size, save a PDF or an SVG.')}</p>
              ) : mode === 'one' ? (
                <>
                  <Field label={t('File type')}>
                    <Select aria-label={t('File type')} value={fileType} onChange={(v) => setFileType(v as 'pdf' | 'svg')} options={[{ value: 'pdf', label: 'PDF' }, { value: 'svg', label: 'SVG' }]} />
                  </Field>
                  <Field label={t('Paper')}>
                    <Select aria-label={t('Paper')} value={paper} onChange={(v) => setPaper(v as Paper | 'custom')} options={[...(Object.keys(PAPERS) as Paper[]).map((p) => ({ value: p, label: `${p}, ${PAPERS[p][0]} × ${PAPERS[p][1]} ${t('mm')}` })), { value: 'custom', label: t('Custom size') }]} />
                  </Field>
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
                  <Field label={t('Paper')}>
                    <Select aria-label={t('Paper')} value={sheet} onChange={(v) => setSheet(v as Paper)} options={(['A4', 'A3', 'Letter', 'Tabloid'] as Paper[]).map((p) => ({ value: p, label: p }))} />
                  </Field>
                  <Field label={t('Name size')}>
                    <Select aria-label={t('Name size')} value={String(namePt)} onChange={(v) => setNamePt(Number(v))} options={SIZES.map((n) => ({ value: String(n), label: `${n} ${t('pt')}` }))} />
                  </Field>
                </>
              )}
              {mode !== 'image' && (
                <Field label={t('Orientation')}>
                  <Select aria-label={t('Orientation')} value={orientation} onChange={(v) => setOrientation(v as Orientation)} options={[{ value: 'auto', label: t('Automatic') }, { value: 'portrait', label: t('Portrait') }, { value: 'landscape', label: t('Landscape') }]} />
                </Field>
              )}
              {mode !== 'image' && (
                <Field label={t('Margins')}>
                  <Select aria-label={t('Margins')} value={margin} onChange={(v) => setMargin(v as MarginPreset)} options={[{ value: 'narrow', label: `${t('Narrow')}, ${MARGIN_PRESETS.narrow} ${t('mm')}` }, { value: 'normal', label: `${t('Normal')}, 10 ${t('mm')}` }, { value: 'wide', label: `${t('Wide')}, ${MARGIN_PRESETS.wide} ${t('mm')}` }]} />
                </Field>
              )}
              {mode === 'one' && <CheckRow align="start" checked={titleBlock} onChange={(e) => setTitleBlock(e.target.checked)} label={t('Title block: family, people, date')} />}
              <Field label={t('Legend_panel')}>
                <Select aria-label={t('Legend_panel')} value={placement === 'corner' && !planned.cornerFree ? 'auto' : placement} onChange={(v) => setPlacement(v as Placement)} options={[
                  { value: 'auto', label: <span className="flex items-center gap-2"><WandSparkles size={14} /> {t('Automatic')}</span> },
                  { value: 'left', label: <span className="flex items-center gap-2"><PanelLeft size={14} /> {t('Left')}</span> },
                  { value: 'right', label: <span className="flex items-center gap-2"><PanelRight size={14} /> {t('Right')}</span> },
                  { value: 'top', label: <span className="flex items-center gap-2"><PanelTop size={14} /> {t('Top')}</span> },
                  { value: 'bottom', label: <span className="flex items-center gap-2"><PanelBottom size={14} /> {t('Bottom')}</span> },
                  { value: 'corner', label: <span className="flex items-center gap-2"><PictureInPicture2 size={14} /> {t('In a free corner')}</span>, disabled: !planned.cornerFree },
                  { value: 'none', label: <span className="flex items-center gap-2"><Ban size={14} /> {t('No legend')}</span> },
                ]} />
              </Field>
              {mode === 'sheets' && placement !== 'none' && (
                <Field label={t('Legend on the sheets')}>
                  <Select aria-label={t('Legend on the sheets')} value={sheetLegend} onChange={(v) => setSheetLegend(v as 'every' | 'first')} options={[{ value: 'every', label: t('Repeated on every sheet') }, { value: 'first', label: t('On the first sheet only') }]} />
                </Field>
              )}
              {placement !== 'none' && (
                <Field label={t('Legend size')}>
                  <Select aria-label={t('Legend size')} value={legendSize} onChange={(v) => setLegendSize(v as LegendSize)} options={[{ value: 'small', label: t('Small') }, { value: 'medium', label: t('Medium') }, { value: 'large', label: t('Large') }]} />
                </Field>
              )}
              {mode === 'image' && (
                <>
                  <Field label={t('Resolution')}>
                    <Select aria-label={t('Resolution')} value={String(dpi)} onChange={(v) => setDpi(Number(v))} options={[150, 300, 600].map((n) => ({ value: String(n), label: `${n} ${t('dpi')}` }))} />
                  </Field>
                  <Field label={t('Background')}>
                    <Select aria-label={t('Background')} value={background} onChange={(v) => setBackground(v as 'white' | 'paper' | 'none')} options={[{ value: 'white', label: t('White') }, { value: 'paper', label: t('Paper tone') }, { value: 'none', label: t('Transparent') }]} />
                  </Field>
                </>
              )}
              <CheckRow align="start" checked={genogram} onChange={(e) => setGenogram(e.target.checked)} label={t('Genogram: markers and relationship lines')} />
              {planned.print?.squeezed && <p className="text-rust">{t('The legend is long, so its text is small.')}</p>}
              {canEdit && <CheckRow align="start" checked={hideLiving} onChange={(e) => setHideLiving(e.target.checked)} label={t('Hide living relatives')} />}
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
                  <Button variant="primary" disabled={busy !== null || !printed.persons.length} onClick={() => void picture(false)}><ACTIONS.download.icon size={14} /> {busy === null ? t('Download the picture') : `${t('Making the picture')}: ${busy}%`}</Button>
                  {canShare && <Button variant="bar" disabled={busy !== null || !printed.persons.length} onClick={() => void picture(true)}><ACTIONS.share.icon size={14} /> {t('Send')}</Button>}
                </div>
              ) : (
                <Button variant="primary" className="self-start" disabled={busy !== null || !printed.persons.length} onClick={save}><ACTIONS.download.icon size={14} /> {busy === null ? (mode === 'one' && fileType === 'svg' ? t('Download SVG') : t('Download PDF')) : `${t('Preparing the file')}: ${busy}%`}</Button>
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

PrintDialog.prepare = () => Promise.all([loadChartExport(), loadRenderJobs()])
