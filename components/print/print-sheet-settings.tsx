'use client'
// How to save: one sheet, sheets to tape, or a picture; the paper, its margins and size.
import { FileText, Grid2x2, Image as ImageIcon, RectangleHorizontal, RectangleVertical, WandSparkles } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Segmented } from '@/components/ui/segmented'
import { Select } from '@/components/ui/select'
import { useApp } from '@/lib/client'
import { CUSTOM_LIMITS, MARGIN_PRESETS, PAPERS, type Paper } from '@/lib/graph/print-plan'
import { translate } from '@/lib/i18n'
import { SIZES } from './print-model'
import { Line, Section } from './print-parts'
import type { PrintOptions } from './print-types'

export function SheetSettings({ options, customMm }: { options: PrintOptions; customMm: [number, number] }) {
  const { t, lang } = useApp()
  const { mode, setMode, paper, setPaper, sheet, setSheet, namePt, setNamePt, dpi, setDpi, orientation, setOrientation, margin, setMargin, custom, setCustom } = options
  const paperOptions = (mode === 'sheets' ? (['A4', 'A3', 'Letter', 'Tabloid'] as Paper[]) : (Object.keys(PAPERS) as Paper[])).map((p) => ({ value: p as string, label: `${p} · ${PAPERS[p][0]}×${PAPERS[p][1]}` }))
  const turn = (
    <Segmented dense fill iconOnly label={t('Orientation')} value={orientation} onChange={setOrientation} options={[
      { value: 'auto', label: t('Automatic'), title: t('Automatic'), icon: <WandSparkles aria-hidden /> },
      { value: 'portrait', label: t('Portrait'), title: t('Portrait'), icon: <RectangleVertical aria-hidden /> },
      { value: 'landscape', label: t('Landscape'), title: t('Landscape'), icon: <RectangleHorizontal aria-hidden /> },
    ]} />
  )
  return (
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
}
