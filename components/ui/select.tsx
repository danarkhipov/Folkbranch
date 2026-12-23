'use client'
import { useState, type ComponentProps, type ReactNode } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { Select as Primitive } from 'radix-ui'
import { cn } from '@/lib/utils'
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from './command'
import { useFieldProps } from './field'
import { Popover, PopoverContent, PopoverTrigger } from './popover'

export interface SelectOption { value: string; label: ReactNode; disabled?: boolean; /** What the search matches, when the label is not plain text. */ search?: string }

// The list cannot hold an empty value, and "nothing chosen" is a real choice in several places.
const EMPTY = '__empty'
const toList = (v: string) => (v === '' ? EMPTY : v)
const fromList = (v: string) => (v === EMPTY ? '' : v)

/** One look for everything that shows a chosen value and opens a list: a box like a field (`md`, `sm`) or bare text with a chevron (`quiet`, inside a line of text). */
const LOOK = {
  md: 'h-(--h-md) w-full rounded-lg border border-input bg-white pl-3 pr-2.5 text-sm text-ink aria-invalid:border-destructive',
  sm: 'h-(--h-sm) w-full rounded-md border border-input bg-white pl-2 pr-1.5 text-xs text-ink aria-invalid:border-destructive',
  quiet: 'pick min-h-6 max-w-full min-w-0 rounded-md pl-1 pr-0.5 text-xs text-ink-soft hover:bg-muted hover:text-ink',
}
const LOOK_NAME = { md: 'field', sm: 'small', quiet: 'quiet' } as const
const TRIGGER = 'inline-flex min-w-0 items-center justify-between gap-1.5 text-left disabled:opacity-50 data-[placeholder]:text-ink-faint'
const PANEL = 'float z-[60] overflow-hidden !bg-[#fffdf8] text-sm text-ink'

type Size = 'md' | 'sm' | 'quiet'

/** The trigger of any picker that is not a list of options (a person, a kind, a place): a button that looks like the Select's box, with the chevron. Give it the chosen value as children. */
export function PickerButton({ size = 'md', className, children, ref, ...props }: ComponentProps<'button'> & { size?: Size }) {
  const a11y = useFieldProps({ 'aria-describedby': props['aria-describedby'], 'aria-invalid': props['aria-invalid'] })
  return (
    <button type="button" data-kit="picker" data-look={LOOK_NAME[size]} ref={ref} className={cn(TRIGGER, LOOK[size], size === 'sm' && 'pointer-coarse:min-h-11', className)} {...props} {...a11y}>
      <span className="flex min-w-0 flex-1 items-center gap-2 break-anywhere">{children}</span>
      <ChevronDown size={size === 'md' ? 15 : 12} className="flex-none text-ink-soft" aria-hidden />
    </button>
  )
}

/**
 * The one dropdown of the app. A short list (up to about twelve) is the native-looking list; `searchable` is a list with a search
 * box above it, for a long one (languages, kinds, places). `size` is `md` (a form field), `sm` (a dense row) or `quiet`.
 */
export function Select({ value, onChange, options, size = 'md', searchable, searchPlaceholder, emptyText, placeholder, disabled, className, title, invalid, 'aria-label': ariaLabel, 'data-force-focus': forceFocus }: {
  value: string
  onChange: (value: string) => void
  options: SelectOption[]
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
  // A value with no option of its own shows the placeholder: given one the list lacks, the trigger would stand empty.
  const known = options.some((o) => o.value === value)
  const triggerClass = cn(TRIGGER, LOOK[size], size === 'sm' && 'pointer-coarse:min-h-11', className)
  if (searchable) {
    const current = options.find((o) => o.value === value)
    return (
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" role="combobox" aria-expanded={open} aria-label={ariaLabel} title={title} disabled={disabled} data-kit="select" data-look={LOOK_NAME[size]} data-force-focus={forceFocus} data-placeholder={current ? undefined : ''} className={triggerClass} {...a11y}>
            <span className="min-w-0 truncate">{current ? current.label : placeholder}</span>
            <ChevronDown size={size === 'md' ? 15 : 12} className="flex-none text-ink-soft" aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className={cn(PANEL, 'w-(--radix-popover-trigger-width) min-w-56 max-w-[min(420px,calc(var(--app-w)-16px))] p-0')}>
          <Command>
            <CommandInput placeholder={searchPlaceholder} aria-label={searchPlaceholder ?? ariaLabel} />
            <CommandList>
              <CommandEmpty>{emptyText}</CommandEmpty>
              {options.map((o) => (
                <CommandItem key={o.value} value={`${o.search ?? (typeof o.label === 'string' ? o.label : '')} ${o.value}`} disabled={o.disabled} onSelect={() => { setOpen(false); onChange(o.value) }}>
                  <span className="min-w-0 flex-1">{o.label}</span>
                  {o.value === value && <Check size={14} className="flex-none text-ink-soft" aria-hidden />}
                </CommandItem>
              ))}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    )
  }
  return (
    <Primitive.Root value={known ? toList(value) : ''} onValueChange={(v) => onChange(fromList(v))} disabled={disabled}>
      <Primitive.Trigger title={title} aria-label={ariaLabel} data-kit="select" data-look={LOOK_NAME[size]} data-force-focus={forceFocus} className={triggerClass} {...a11y}>
        <span className="min-w-0 truncate"><Primitive.Value placeholder={placeholder} /></span>
        <Primitive.Icon className="flex-none text-ink-soft"><ChevronDown size={size === 'md' ? 15 : 12} /></Primitive.Icon>
      </Primitive.Trigger>
      <Primitive.Portal>
        <Primitive.Content position="popper" sideOffset={4} collisionPadding={8} className={cn(PANEL, 'max-h-[min(320px,var(--radix-select-content-available-height))] min-w-[var(--radix-select-trigger-width)] max-w-[min(420px,calc(var(--app-w)-16px))]')}>
          <Primitive.Viewport className="p-1">
            {options.map((o) => (
              <Primitive.Item key={o.value} value={toList(o.value)} disabled={o.disabled} className="relative flex min-h-8 cursor-pointer select-none items-center rounded-md py-1 pl-2 pr-7 outline-none data-[highlighted]:bg-muted data-[disabled]:cursor-default data-[disabled]:opacity-50 pointer-coarse:min-h-11">
                <Primitive.ItemText>{o.label}</Primitive.ItemText>
                <Primitive.ItemIndicator className="absolute right-2 text-ink-soft"><Check size={14} /></Primitive.ItemIndicator>
              </Primitive.Item>
            ))}
          </Primitive.Viewport>
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  )
}
