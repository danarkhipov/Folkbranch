'use client'
// The look of an own marker kind: an icon searched over the Lucide library (in English and Russian) or the family's own
// picture uploaded, and a colour, with a preview of the badge as the chart draws it. One component for Settings →
// Genogram and for the card's «make your own marker» form, so both offer the same.
import { useMemo, useRef, useState } from 'react'
import { Check, Search, Upload, X } from 'lucide-react'
import { inputClass } from '@/components/ui/input'
import { useApp } from '@/lib/client'
import { colorOf, MARKER_COLORS, OWN_ICONS, type MarkerColor, type MarkerKind } from '@/lib/genogram'
import { findIconsAnyLang, lucideName } from '@/lib/icon-search'
import { checkMarkerImage, MARKER_IMAGE_MAX, MARKER_IMAGE_TYPES } from '@/lib/marker-image'
import { cn } from '@/lib/utils'
import { MarkerBadge } from './marker-badge'
import { MarkerIcon } from './genogram-icons'

export const COLOR_NAMES: Record<MarkerColor, string> = { amber: 'Amber', indigo: 'Indigo', rose: 'Rose', brick: 'Brick', moss: 'Moss', teal: 'Teal', mauve: 'Mauve', stone: 'Stone', sky: 'Sky', graphite: 'Graphite' }

export interface KindLook { color: MarkerColor; icon: string; image: string | null }

/**
 * Arrow keys, Home and End move the choice within a group of radio buttons, which the Tab key enters once, at the
 * chosen one: in a grid, up and down go a row at a time.
 */
export function radioKeys(ev: React.KeyboardEvent<HTMLElement>) {
  const items = [...ev.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')]
  const at = items.indexOf(ev.target as HTMLElement)
  if (at < 0) return
  const columns = Math.max(1, items.filter((b) => b.offsetTop === items[0].offsetTop).length)
  const to = { ArrowRight: at + 1, ArrowLeft: at - 1, ArrowDown: at + columns, ArrowUp: at - columns, Home: 0, End: items.length - 1 }[ev.key]
  if (to === undefined) return
  ev.preventDefault()
  const next = items[Math.min(items.length - 1, Math.max(0, to))]
  next.focus()
  next.click()
}

const readFile = (file: File) => new Promise<string>((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(String(r.result))
  r.onerror = () => reject(r.error)
  r.readAsDataURL(file)
})


/** Colour, icon (searched or uploaded) and, when `preview` is given, the badge as it will look on the chart. */
export function MarkerKindFields({ value, onChange, preview }: { value: KindLook; onChange: (patch: Partial<KindLook>) => void; preview?: { label: string } }) {
  const { t, lang } = useApp()
  const draft = value
  const set = onChange
  const [iconQuery, setIconQuery] = useState('')
  const [imageError, setImageError] = useState('')
  const file = useRef<HTMLInputElement>(null)
  const query = iconQuery.trim()
  const found = useMemo(() => (query ? findIconsAnyLang(query, lang) : null), [query, lang])
  // With no search, the suggested icons, and the chosen one first when it is not among them.
  const icons = found ? found.names : OWN_ICONS.includes(draft.icon) ? OWN_ICONS : [draft.icon, ...OWN_ICONS]
  const chosen = (name: string) => name === draft.icon || name === lucideName(draft.icon)
  // The chosen icon takes the Tab stop; with it out of the list, the first one does.
  const tabStop = icons.find(chosen) ?? icons[0]
  const colorName = (c: MarkerColor) => t(COLOR_NAMES[c])
  const upload = async (f: File) => {
    setImageError('')
    const wrongType = t('An icon must be a PNG, SVG or WebP file.')
    if (!(MARKER_IMAGE_TYPES as readonly string[]).includes(f.type)) return setImageError(wrongType)
    if (f.size > MARKER_IMAGE_MAX) return setImageError(t('The file is larger than 64 KB. Make it smaller and try again.'))
    let url: string
    try { url = await readFile(f) } catch { return setImageError(t('The file could not be read.')) }
    const check = checkMarkerImage(url)
    if (check.ok) set({ image: url })
    else setImageError(check.reason === 'type' ? wrongType : check.reason === 'size' ? t('The file is larger than 64 KB. Make it smaller and try again.') : t('This file is not a picture that can be used as an icon. An SVG must hold a drawing only, without scripts or links.'))
  }
  const badge: MarkerKind = { id: 'preview', builtin: false, label: preview?.label ?? '', description: '', category: '', color: draft.color, icon: draft.image ?? draft.icon, iconName: draft.icon, glyph: '•', sensitive: false, sensitiveWhileLiving: false, optIn: false, hidden: false, position: 0 }
  return (
    <>
      {preview && (
        <div className="flex items-center gap-2.5 rounded-lg bg-muted px-3 py-2" data-marker-preview>
          <MarkerBadge kind={badge} size={34} />
          <span className="min-w-0 flex-1 text-xs text-ink-soft">{t('How it will look on the chart')}{preview.label.trim() && <>: <span className="break-anywhere font-medium text-ink">{preview.label.trim()}</span></>}</span>
        </div>
      )}
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-xs text-ink-soft">{t('Color')}: <span className="font-medium text-ink">{colorName(draft.color)}</span></legend>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('Color')} onKeyDown={radioKeys}>
          {MARKER_COLORS.map((c) => (
            <button key={c} type="button" role="radio" aria-checked={draft.color === c} tabIndex={draft.color === c ? 0 : -1} aria-label={colorName(c)} title={colorName(c)} onClick={() => set({ color: c })} className={cn('grid size-10 place-items-center rounded-full border-2 sm:size-8', draft.color === c && 'ring-2 ring-ink ring-offset-2 ring-offset-paper')} style={{ background: colorOf(c).bg, borderColor: colorOf(c).fg, color: colorOf(c).fg }}>
              {draft.color === c && <Check size={16} strokeWidth={3} aria-hidden />}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1 text-xs text-ink-soft">{t('Icon')}</legend>
        <div className="flex flex-wrap items-center gap-2">
          {draft.image ? (
            <>
              <span className="inline-grid size-9 flex-none place-items-center rounded-full border" style={{ background: colorOf(draft.color).bg, color: colorOf(draft.color).fg, borderColor: colorOf(draft.color).border }}><MarkerIcon name={draft.image} size={20} /></span>
              <span className="min-w-0 flex-1 text-xs text-ink-soft">{t('Your uploaded icon is shown instead of the one chosen below.')}</span>
              <button type="button" className="bar-btn border border-border" onClick={() => file.current?.click()}><Upload size={14} /> {t('Replace')}</button>
              <button type="button" className="bar-btn text-destructive" onClick={() => { setImageError(''); set({ image: null }) }}><X size={14} /> {t('Remove the uploaded icon')}</button>
            </>
          ) : (
            <>
              <button type="button" className="bar-btn border border-border" onClick={() => file.current?.click()}><Upload size={14} /> {t('Upload an icon')}</button>
              <span className="text-xs text-ink-soft">{t('PNG, SVG or WebP, up to 64 KB')}</span>
            </>
          )}
          <input ref={file} type="file" hidden accept={MARKER_IMAGE_TYPES.join(',')} aria-label={t('Upload an icon')} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(f) }} />
        </div>
        {imageError && <p role="alert" className="text-xs text-destructive">{imageError}</p>}
        <div className="relative">
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-faint" aria-hidden />
          <input type="search" className={cn(inputClass, 'h-8 pl-8')} value={iconQuery} onChange={(e) => setIconQuery(e.target.value)} placeholder={t('Find an icon')} aria-label={t('Find an icon')} />
        </div>
        <p className="text-xs text-ink-soft" aria-live="polite">
          {!found ? t('Suggested icons. Search to see all of them.')
            : !found.total ? t('No icons found. Try another word.')
              : found.total > found.names.length ? t('Showing {n} of {total}: add a word to narrow it.').replace('{n}', String(found.names.length)).replace('{total}', String(found.total))
                : t('Icons found: {n}').replace('{n}', String(found.total))}
        </p>
        {icons.length > 0 && (
          <div className="grid max-h-48 grid-cols-[repeat(auto-fill,minmax(40px,1fr))] gap-1 overflow-y-auto rounded-lg border border-border bg-white p-1" role="radiogroup" aria-label={t('Icon')} onKeyDown={radioKeys}>
            {icons.map((name) => (
              <button key={name} type="button" role="radio" aria-checked={chosen(name)} tabIndex={name === tabStop ? 0 : -1} aria-label={name} title={name} onClick={() => set({ icon: name })} className={cn('grid size-10 place-items-center rounded-md text-ink-soft hover:bg-muted hover:text-ink', chosen(name) && 'bg-ink text-white hover:bg-ink hover:text-white')}><MarkerIcon name={name} size={17} /></button>
            ))}
          </div>
        )}
      </fieldset>
    </>
  )
}
