'use client'
// How it looks (the key, the background, the genogram, the title) and which kind of file.
import { Ban, PanelBottom, PanelLeft, PanelRight, PanelTop, PictureInPicture2, Type, WandSparkles } from 'lucide-react'
import { CheckRow } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Segmented } from '@/components/ui/segmented'
import { Select } from '@/components/ui/select'
import { useApp } from '@/lib/client'
import { type Placement } from '@/lib/print-legend'
import { Line, Section, swatch } from './print-parts'
import type { PrintModel, PrintOptions } from './print-types'

export function LookSettings({ options, planned, chartStyle }: { options: PrintOptions; planned: PrintModel['planned']; chartStyle: PrintModel['chartStyle'] }) {
  const { t } = useApp()
  const { mode, genogram, setGenogram, placement, setPlacement, legendSize, setLegendSize, background, setBackground, backgroundColor, setBackgroundColor, texture, setTexture, titleBlock, setTitleBlock, ground, setGround, sheetLegend, setSheetLegend } = options
  return (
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
}

export function FileSettings({ options }: { options: PrintOptions }) {
  const { t } = useApp()
  const { mode, background, imageType, setImageType, encodeQuality, setEncodeQuality, fileType, setFileType } = options
  return mode !== 'sheets' && (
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
}
