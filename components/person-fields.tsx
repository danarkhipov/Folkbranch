'use client'
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { sync, useApp, useDates, useT, useWords } from '@/lib/client'
import { isUrl, splitText } from '@/lib/linkify'
import { markParts } from '@/lib/search/mark'
import { formatDate } from '@/lib/dates-format'
import { cn } from '@/lib/utils'
import { shownTags, type Certainty } from '@/lib/types'
import { Select } from '@/components/ui/select'
import { Segmented as KitSegmented } from '@/components/ui/segmented'
import { Textarea } from '@/components/ui/textarea'
import { OptionList } from './ui/picker-list'
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover'
import { MenuRow } from '@/components/ui/menu'
import { Input } from '@/components/ui/input'
import { ActionButton } from '@/components/ui/action-button'

/** The words a search found, while the card it led to is open. */
export const SearchTerms = createContext<string[]>([])

/** Text that wraps and grows with what is typed, so no value is ever cut off, in a line of its own or inside a sentence. */
export function GrowText({ value, fit, className, confirmed, contact, ...rest }: { value: string; confirmed?: string; contact?: boolean; fit?: boolean; className?: string } & Omit<React.ComponentProps<'textarea'>, 'value'>) {
  const terms = useContext(SearchTerms)
  const draft = useRef<ReturnType<typeof sync.fieldDraft> | null>(null)
  const [dirty, setDirty] = useState(false)
  const typed = useRef('')
  useEffect(() => {
    if (dirty || !draft.current || confirmed === undefined || confirmed.trim() !== typed.current.trim()) return
    // A matching optimistic value alone does not prove that IndexedDB has committed.
    const copy = draft.current
    const clear = () => {
      if (draft.current !== copy || !sync.status.get().durable || typed.current.trim() !== confirmed.trim()) return
      void copy.clear()
      draft.current = null
    }
    clear()
    return draft.current ? sync.status.subscribe(clear) : undefined
  }, [confirmed, dirty])
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => {
      window.removeEventListener('beforeunload', warn)
    }
  }, [dirty])
  // A text box cannot colour part of its text, so the colour lies under it, letter for letter.
  const parts = terms.length ? markParts(value, terms) : []
  return (
    <span className={cn('grow-text', fit && 'fit')} data-value={value || rest.placeholder || ' '}>
      {parts.some((p) => p.mark) && <span className="grow-marks" aria-hidden="true">{parts.map((p, i) => (p.mark ? <mark key={i} className="search-mark">{p.text}</mark> : p.text))}</span>}
      {/* Short values (a name, a place, a note) are not prose: the kit's Textarea leaves their spelling alone. */}
      <Textarea
        variant="inline"
        rows={1}
        value={value}
        className={className}
        {...rest}
        // One line of meaning: pasted line breaks become spaces, and Enter finishes.
        onChange={(e) => {
          e.target.value = e.target.value.replace(/\s*\n\s*/g, ' ')
          rest.onChange?.(e)
          if (confirmed === undefined) return // The page title has its own document store.
          typed.current = e.target.value
          const label = rest['aria-label'] ?? rest.placeholder ?? ''
          if (draft.current) void draft.current.save(e.target.value)
          else draft.current = sync.fieldDraft(label, e.target.value, !!contact)
          setDirty(true)
        }}
        onBlur={e => {
          setDirty(false)
          rest.onBlur?.(e)
        }}
      />
    </span>
  )
}

/** A value to read: long ones wrap, and an address can be pressed. */
export function ReadText({ value, className }: { value: string; className?: string }) {
  return (
    <span className={cn('break-anywhere whitespace-pre-wrap', className)}>
      {splitText(value).map((p, i) => (p.href ? <a key={i} href={p.href} target="_blank" rel="noreferrer noopener" className="underline underline-offset-2 hover:text-ink">{p.text}</a> : p.text))}
    </span>
  )
}

/** Beside a field holding an address: open it without having to copy it. */
export function OpenAddress({ value }: { value: string }) {
  const t = useT()
  if (!isUrl(value)) return null
  // Only an http or https address becomes a link (isUrl says so; the URL parser says it again, for what is put in the href).
  let href: string
  try {
    const url = new URL(value.trim())
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    href = url.href
  } catch { return null }
  return <a href={href} target="_blank" rel="noreferrer noopener" aria-label={t('Open the link')} title={t('Open the link')} className="flex-none grid place-items-center size-6 [@media(pointer:coarse)]:size-10 text-ink-soft hover:text-ink"><ExternalLink size={13} /></a>
}

/** A button that opens a short list, for adding something: an action, not a field holding a value. */
export function AddMenu({ label, items, onPick }: { label: string; items: [string, string][]; onPick: (value: string) => void }) {
  const [open, setOpen] = useState(false)
  const picked = useRef(false)
  return (
    <Popover modal open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild data-picker-trigger="">
        <ActionButton action="add" variant="secondary" size="sm" className="add-btn self-start">{label}</ActionButton>
      </PopoverTrigger>
      <PopoverContent size="md" listTitle={label} align="start" className="p-0" onCloseAutoFocus={(event) => {
        // A new row focuses its first empty field. Escape still returns to the trigger.
        if (picked.current) event.preventDefault()
        picked.current = false
      }}>
        <OptionList options={items.map(([value, label]) => ({ value, label }))} onPick={(value) => { picked.current = true; setOpen(false); onPick(value) }} />
      </PopoverContent>
    </Popover>
  )
}

export function Field({ value, onSave, placeholder, className, readOnly, id, suggestions, fit, label, autoFocus, onEditing, address }: { label?: string; autoFocus?: boolean; onEditing?: (editing: boolean) => void; address?: boolean; fit?: boolean; value: string; onSave: (v: string) => void; placeholder?: string; className?: string; readOnly?: boolean; id?: string; suggestions?: string[] }) {
  const [v, setV] = useState(value)
  const [focused, setFocused] = useState(false)
  const { t, notify } = useWords()
  const picked = useRef<string | null>(null)
  const typingOver = useRef<string | null>(null)
  // A relative's edit arriving now must not wipe what is being typed; the comparison on save settles it.
  useEffect(() => { if (typingOver.current === null) setV(value) }, [value])
  if (readOnly) return value ? <ReadText value={value} className={className} /> : fit ? null : <span />
  const typed = v.trim().toLowerCase()
  const hints = focused && typed && suggestions ? suggestions.filter((s) => s.toLowerCase().includes(typed) && s.toLowerCase() !== typed).slice(0, 5) : []
  return (
    <span className={cn('relative min-w-0', fit ? 'inline-flex max-w-full' : address ? 'flex items-start gap-2' : 'block w-full')}>
      <GrowText
        confirmed={value}
        id={id}
        fit={fit}
        className={className}
        value={v}
        autoFocus={autoFocus}
        aria-label={label ?? placeholder}
        placeholder={placeholder}
        onChange={(e) => setV(e.target.value)}
        onFocus={() => { typingOver.current = value; setFocused(true); onEditing?.(true) }}
        onBlur={() => {
          setFocused(false)
          onEditing?.(false)
          const text = picked.current ?? v
          picked.current = null
          const started = typingOver.current
          typingOver.current = null
          if (text === value || text === started) return setV(value)
          // Someone changed it while this was being typed: theirs stands, and what was typed is not lost from view.
          if (started !== null && started !== value) {
            notify(`${t('This was just changed on another device or by someone else. The new version is shown; please check it.')} ${t('What you typed')}: ${text}`)
            return setV(value)
          }
          onSave(text)
        }}
        onKeyDown={(e) => { if (!e.nativeEvent.isComposing && (e.key === 'Enter' || e.key === 'Escape')) { e.preventDefault(); e.stopPropagation(); e.currentTarget.blur() } }}
      />
      {address && <OpenAddress value={v} />}
      {hints.length > 0 && <Hints items={hints} onPick={(x) => { picked.current = x; setV(x); (document.activeElement as HTMLElement | null)?.blur() }} />}
    </span>
  )
}

/** What was typed before, under the field. The press must not take focus away, or the field would save half a word. */
export function Hints({ items, onPick }: { items: string[]; onPick: (value: string) => void }) {
  return (
    <span className="absolute left-0 top-full z-20 mt-0.5 flex max-w-full min-w-40 flex-col overflow-hidden rounded-lg border border-border bg-white text-sm shadow-sm">
      {items.map((h) => <MenuRow key={h} className="min-h-7 rounded-none px-2.5 py-1" onMouseDown={(e) => { e.preventDefault(); onPick(h) }}>{h}</MenuRow>)}
    </span>
  )
}

export const CERTAINTY: Record<Certainty, string> = { documented: 'documented', family: 'family account', assumed: 'assumption' }

/** Adds a label on Enter; suggests existing ones so the same group is reused, not retyped. */
export function TagInput({ existing, onAdd }: { existing: string[]; onAdd: (tag: string) => void }) {
  const { t, graph } = useApp()
  const [v, setV] = useState('')
  const known = useMemo(() => [...new Set(graph.persons.flatMap((p) => shownTags(p.tags)))].filter((x) => !existing.includes(x)), [graph, existing])
  const hint = known.filter((x) => v.trim() && x.toLowerCase().startsWith(v.trim().toLowerCase())).slice(0, 3)
  const add = (tag: string) => {
    const clean = tag.trim()
    if (clean && !existing.includes(clean)) onAdd(clean)
    setV('')
  }
  return (
    <span className="relative max-w-full">
      <Input
        size="sm" className="w-44 max-w-full"
        value={v}
        placeholder={t('Group or label')}
        aria-label={t('Group or label')}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(hint[0] ?? v) } }}
        onBlur={() => v.trim() && add(v)}
      />
      {hint.length > 0 && (
        <span className="absolute left-0 top-full z-10 flex flex-col max-w-56 rounded-lg border border-border bg-white shadow-sm text-xs overflow-hidden">
          {hint.map((h) => <MenuRow key={h} className="min-h-7 rounded-none px-2.5 py-1 text-xs" onMouseDown={(e) => { e.preventDefault(); add(h) }}>{h}</MenuRow>)}
        </span>
      )}
    </span>
  )
}

const QUALIFIERS: [string, string][] = [['', 'exact'], ['~', 'about'], ['<', 'before'], ['>', 'after']]

/** A date with how sure it is: stored as the "~1890", "<1890", ">1890" that GEDCOM export understands. */
export function DateField({ label, accuracyAfter, value, onSave, readOnly, placeholder, id }: { label?: string; accuracyAfter?: boolean; value: string; onSave: (v: string) => void; readOnly: boolean; placeholder: string; id?: string }) {
  const { t, dates } = useWords()
  const fmt = useDates()
  const m = value.match(/^([~<>])\s*(.*)$/)
  const q = m?.[1] ?? ''
  const rest = m ? m[2] : value
  // Blur and a click on accuracy can precede the same refresh.
  const latest = useRef({ rest, q })
  useEffect(() => { latest.current = { rest, q } }, [rest, q])
  // The field shows the date in the person's format and takes it back in the same way (and ISO, and 08.08.1970): what is saved is the stored form.
  const shown = formatDate(rest, dates.lang, { format: dates.format })
  const save = (typed: string) => {
    const text = typed.trim()
    if (!text) { latest.current = { rest: '', q: '' }; return onSave('') }
    const stored = fmt.store(text)
    if (stored === null) return
    const next = /^[~<>]/.test(stored) ? stored : latest.current.q + stored
    latest.current = { rest: next.replace(/^[~<>]\s*/, ''), q: next.match(/^[~<>]/)?.[0] ?? '' }
    if (next !== value) onSave(next)
  }
  const input = <Field label={label} id={id} readOnly={readOnly} value={shown} placeholder={placeholder} onSave={save} />
  const after = accuracyAfter && !readOnly
  return (
    <div className={cn('flex gap-x-2 gap-y-1 min-w-0 w-full', after ? 'items-center flex-wrap' : 'items-baseline')}>
      {after && <div className="min-w-0 flex-[1_1_5.5rem]">{input}</div>}
      {rest && (readOnly
        ? q && <span className="text-ink-soft flex-none">{t(QUALIFIERS.find(([k]) => k === q)![1])}</span>
        : <Select size="quiet" className="flex-none" aria-label={t('Date accuracy')} value={q} onChange={(v) => { if (latest.current.rest) { latest.current.q = v; onSave(v + latest.current.rest) } }} options={QUALIFIERS.map(([k, label]) => ({ value: k, label: t(label) }))} />)}
      {!after && input}
    </div>
  )
}

/** A row of choices shown at once: one click picks, nothing hides behind a drop-down. The kit's Segmented, with the card's `[value, words]` options. */
export function Segmented<T extends string>({ value, options, disabled, onChange, label, id, className, fill }: { className?: string; value: T; options: [T, string][]; disabled?: boolean; onChange: (v: T) => void; label: string; id?: string; fill?: boolean }) {
  return <KitSegmented className={className} id={id} label={label} disabled={disabled} fill={fill} value={value} onChange={onChange} options={options.map(([v, text]) => ({ value: v, label: text }))} />
}
