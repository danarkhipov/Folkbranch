'use client'
import { useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { Select as Primitive } from 'radix-ui'
import { cn } from '@/lib/utils'
import { OptionList, type PickerOption } from './picker-list'
import { useFieldProps } from './field'
import { Popover, PopoverContent, PopoverTrigger } from './popover'
import { useFloat } from './float'
import { ListHeader } from './list-header'
import { useScrollEdges } from './scroll-edges'

export type SelectOption = PickerOption

// The list cannot hold an empty value, and "nothing chosen" is a real choice in several places.
const EMPTY = '__empty'
const toList = (v: string) => (v === '' ? EMPTY : v)
const fromList = (v: string) => (v === EMPTY ? '' : v)

/**
 * One look for everything that shows a chosen value and opens a list: a box like a field (`md`, `sm`) or bare text with a
 * chevron (`quiet`, inside a line of text). Under a finger all three are one and the same box: 44 px tall, 16 px words, the
 * chevron at the end (globals.css, "Under a finger a select is one box").
 */
const LOOK = {
  md: 'h-(--h-md) w-full rounded-lg border border-input bg-white pl-3 pr-2.5 text-sm text-ink aria-invalid:border-destructive',
  sm: 'h-(--h-sm) w-full rounded-md border border-input bg-white pl-2 pr-1.5 text-xs text-ink aria-invalid:border-destructive',
  quiet: 'pick min-h-6 max-w-full min-w-0 rounded-md pl-1 pr-0.5 text-xs text-ink-soft hover:bg-muted hover:text-ink',
}
const LOOK_NAME = { md: 'field', sm: 'small', quiet: 'quiet' } as const
const TRIGGER = 'select-box inline-flex min-w-0 items-center justify-between gap-1.5 text-left disabled:opacity-50 data-[placeholder]:text-ink-faint'
const PANEL = 'float relative z-[60] overflow-hidden !bg-[#fffdf8] text-[14px] text-ink'
/** As wide as its field at least, and wider up to 420 px for long words; never wider than the window. */
const PANEL_W = 'max-w-[min(max(420px,var(--field-w)),calc(var(--app-w)-16px))]'

type Size = 'md' | 'sm' | 'quiet'

/** The trigger of any picker that is not a list of options (a person, a kind, a place): a button that looks like the Select's box, with the chevron. Give it the chosen value as children. */
export function PickerButton({ size = 'md', open, className, children, ref, ...props }: ComponentProps<'button'> & { size?: Size; /** Given, the button is a combobox: it says whether its list is open. */ open?: boolean }) {
  const a11y = useFieldProps({ 'aria-describedby': props['aria-describedby'], 'aria-invalid': props['aria-invalid'] })
  return (
    <button type="button" data-kit="picker" data-look={LOOK_NAME[size]} ref={ref} {...(open === undefined ? {} : { role: 'combobox', 'aria-expanded': open, 'aria-haspopup': 'listbox' as const })} className={cn(TRIGGER, LOOK[size], className)} {...props} {...a11y}>
      <span className="flex min-w-0 flex-1 items-center gap-2 break-anywhere">{children}</span>
      <ChevronDown size={size === 'md' ? 15 : 12} className="flex-none text-ink-soft" aria-hidden />
    </button>
  )
}

/** The list scrolls inside itself, and the side that has more fades, with an arrow at the foot: a list that ended at the edge of a line looked whole. */
function List({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  useScrollEdges(box, 'y')
  return (
    <>
      <Primitive.Viewport ref={box} className="edge-y p-1">{children}</Primitive.Viewport>
      <span className="edge-more" aria-hidden><ChevronDown size={16} /></span>
    </>
  )
}

/** Long lists add a search field. Short lists keep Radix typeahead. */
export function Select({ value, onChange, options, side, panelClassName, size = 'md', searchable, searchPlaceholder, emptyText, placeholder, disabled, className, title, invalid, 'aria-label': ariaLabel, 'data-force-focus': forceFocus }: {
  value: string
  onChange: (value: string) => void
  options: SelectOption[]
  side?: 'top' | 'bottom'
  panelClassName?: string
  size?: Size
  searchable?: boolean
  searchPlaceholder?: string
  /** Said when the search finds nothing (searchable only). */
  emptyText?: string
  placeholder?: string
  disabled?: boolean
  className?: string
  title?: string
  invalid?: boolean
  'aria-label'?: string
  /** The kit gallery shows the focused look without moving focus. */
  'data-force-focus'?: ''
}) {
  const a11y = useFieldProps({ 'aria-invalid': invalid ? true : undefined })
  const [open, setOpen] = useState(false)
  // The plain list is one at a time with the other floating things; the searched one is a popover, which already is.
  const [listOpen, setListOpen] = useState(false)
  const float = useFloat(listOpen, () => setListOpen(false))
  // A value with no option of its own shows the placeholder: given one the list lacks, the trigger would stand empty.
  const known = options.some((o) => o.value === value)
  const triggerClass = cn(TRIGGER, LOOK[size], className)
  if (searchable || options.length > 8 || options.some((o) => o.group || o.icon)) {
    const current = options.find((o) => o.value === value)
    return (
      <Popover modal open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" role="combobox" aria-expanded={open} aria-label={ariaLabel} title={title} disabled={disabled} data-kit="select" data-look={LOOK_NAME[size]} data-force-focus={forceFocus} data-placeholder={current ? undefined : ''} className={triggerClass} {...a11y}>
            <span className="min-w-0 truncate">{current ? current.label : placeholder}</span>
            <ChevronDown size={size === 'md' ? 15 : 12} className="flex-none text-ink-soft" aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverContent listTitle={ariaLabel ?? title ?? placeholder ?? ""} align="start" side={side} sideOffset={6}
          onOpenAutoFocus={(e) => { if (matchMedia('(pointer: coarse)').matches) { e.preventDefault(); (e.target as HTMLElement).focus({ preventScroll: true }) } }} className={cn(PANEL, 'w-(--radix-popover-trigger-width) min-w-56 [--field-w:var(--radix-popover-trigger-width)] p-0', PANEL_W, panelClassName)}>
          <OptionList searchable={searchable} options={options} value={value} placeholder={searchPlaceholder} emptyText={emptyText} onPick={(v) => { setOpen(false); onChange(v) }} />
        </PopoverContent>
      </Popover>
    )
  }
  return (
    <Primitive.Root open={listOpen} onOpenChange={setListOpen} value={known ? toList(value) : ''} onValueChange={(v) => onChange(fromList(v))} disabled={disabled}>
      <Primitive.Trigger data-float={float.id} title={title} aria-label={ariaLabel} data-kit="select" data-look={LOOK_NAME[size]} data-force-focus={forceFocus} className={triggerClass} {...a11y}>
        <span className="min-w-0 truncate"><Primitive.Value placeholder={placeholder} /></span>
        <Primitive.Icon className="flex-none text-ink-soft"><ChevronDown size={size === 'md' ? 15 : 12} /></Primitive.Icon>
      </Primitive.Trigger>
      <Primitive.Portal>
        <Primitive.Content data-list-sheet="" data-float={float.id} position="popper" sideOffset={4} collisionPadding={8} className={cn(PANEL, 'max-h-[min(26rem,var(--radix-select-content-available-height))] min-w-[min(var(--radix-select-trigger-width),calc(var(--app-w)-16px))] [--field-w:var(--radix-select-trigger-width)]', PANEL_W)}>
          {listOpen && <ListHeader title={ariaLabel ?? title ?? placeholder} close={() => setListOpen(false)} />}
          <List>
            {options.map((o) => (
              <Primitive.Item key={o.value} value={toList(o.value)} disabled={o.disabled} className="relative flex min-h-8 cursor-pointer select-none items-center rounded-md py-1 pl-2 pr-7 break-anywhere outline-none data-[highlighted]:bg-muted data-[disabled]:cursor-default data-[disabled]:opacity-50 pointer-coarse:min-h-11 pointer-coarse:pl-3">
                <Primitive.ItemText>{o.label}</Primitive.ItemText>
                <Primitive.ItemIndicator className="absolute right-2 text-ink-soft"><Check size={14} /></Primitive.ItemIndicator>
              </Primitive.Item>
            ))}
          </List>
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  )
}
