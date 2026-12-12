'use client'
import { useEffect, useRef, useState } from 'react'
import { CloseButton } from '@/components/ui/icon-button'
import { useApp } from '@/lib/client'
import { parseStored, toStored } from '@/lib/dates-format'
import { EMPTY, MAX_LENGTH, fromDraft, segmentOrder, step, toDraft, type Draft, type Part } from '@/lib/date-segments'
import { cn } from '@/lib/utils'

const WIDTH: Record<Part, string> = { y: 'w-[4.2ch]', m: 'w-[2.6ch]', d: 'w-[2.6ch]' }
const HINT: Record<Part, string> = { y: 'YYYY', m: 'MM', d: 'DD' }
const segClass = 'h-full min-w-0 border-0 bg-transparent p-0 text-center text-sm tabular-nums text-ink outline-none placeholder:text-ink-faint'

/**
 * A date as old family papers have it, in one small box: the year, the month and the day typed one after another in the order
 * of the person's date format (day first for Russian), each jumping to the next when it is full. Up and Down step a box; a
 * date pasted whole ("1887-04-09" or in the person's format) fills all three. Only the year is needed; a month and a day are
 * added when known. Empty is a choice of its own (unknown, still going). It reads and writes the plain text "1887", "1887-04",
 * "1887-04-09"; text it cannot read ("~1930") is shown as it is, and kept until it is changed or cleared.
 * `start` is the year a first step begins from.
 */
export function DateInput({ value, onChange, label, start = 1900, max, disabled, className }: { value: string; onChange: (value: string) => void; label: string; start?: number; max?: number; disabled?: boolean; className?: string }) {
  const { t, dates } = useApp()
  const name: Record<Part, string> = { y: t('Year'), m: t('Month'), d: t('Day') }
  const top = max ?? new Date().getFullYear()
  const { order, sep } = segmentOrder(dates)
  const [draft, setDraft] = useState<Draft>(() => toDraft(value) ?? EMPTY)
  const [raw, setRaw] = useState(() => toDraft(value) === null)
  const [inside, setInside] = useState(false)
  const sent = useRef(value)
  const refs = useRef<Partial<Record<Part, HTMLInputElement | null>>>({})
  // Someone else's change (another device, the tool above) replaces the boxes; what these boxes just sent does not.
  useEffect(() => {
    if (value === sent.current) return
    sent.current = value
    const d = toDraft(value)
    setRaw(d === null)
    setDraft(d ?? EMPTY)
  }, [value])

  const checked = fromDraft(draft)
  const problem = !raw && !checked.ok && (!inside || (draft.y.length >= 3 && draft.m.length > 0 && (draft.m.length === 2 || draft.d.length === 2)))
  const send = (next: Draft) => {
    setDraft(next)
    const c = fromDraft(next)
    if (c.ok && c.value !== sent.current) { sent.current = c.value; onChange(c.value) }
  }
  const focus = (part: Part | undefined) => { const el = part ? refs.current[part] : null; if (el) { el.focus(); el.select() } }
  const at = (part: Part, by: number) => order[order.indexOf(part) + by]
  const clear = () => { sent.current = ''; setRaw(false); setDraft(EMPTY); onChange(''); focus(order[0]) }
  const paste = (text: string) => {
    const r = toStored(text, dates)
    const p = r.ok ? parseStored(r.iso) : null
    if (!p || p.q) return false
    send({ y: String(p.y), m: p.m ? String(p.m).padStart(2, '0') : '', d: p.d ? String(p.d).padStart(2, '0') : '' })
    return true
  }

  return (
    <div role="group" data-kit="date-input" aria-label={label} aria-invalid={problem || undefined} className={cn('min-w-0', className)} onFocus={() => setInside(true)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setInside(false) }}>
      <div className={cn('inline-flex h-(--h-md) max-w-full items-center rounded-lg border bg-white px-1.5 text-sm has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-(--focus-color)', problem ? 'border-destructive' : 'border-input', disabled && 'opacity-50')}>
        {raw ? (
          <input
            className={cn(segClass, 'w-[8ch] text-left')}
            aria-label={`${label}: ${name.y}`}
            title={value}
            value={value}
            disabled={disabled}
            spellCheck={false}
            onChange={(e) => { sent.current = e.target.value; onChange(e.target.value) }}
            onBlur={() => { const r = toStored(value, dates); if (r.ok && r.changed) { sent.current = r.iso; onChange(r.iso) } }}
          />
        ) : order.map((part, i) => (
          <span key={part} className="inline-flex h-full items-center">
            {i > 0 && <span className="select-none px-px text-ink-faint" aria-hidden>{sep}</span>}
            <input
              ref={(el) => { refs.current[part] = el }}
              className={cn(segClass, WIDTH[part])}
              inputMode="numeric"
              autoComplete="off"
              spellCheck={false}
              aria-label={`${label}: ${name[part]}`}
              placeholder={HINT[part]}
              maxLength={MAX_LENGTH[part]}
              disabled={disabled}
              value={draft[part]}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => {
                const v = e.target.value.replace(/\D/g, '').slice(0, MAX_LENGTH[part])
                send({ ...draft, [part]: v })
                // Full, or a first digit no second could follow (a month of 4, a day of 5): on to the next box.
                const done = v.length === MAX_LENGTH[part] || (part === 'm' && v.length === 1 && +v > 1) || (part === 'd' && v.length === 1 && +v > 3)
                if (done && v) { if (v.length === 1) send({ ...draft, [part]: `0${v}` }); focus(at(part, 1)) }
              }}
              onBlur={() => { if (part !== 'y' && draft[part].length === 1) send({ ...draft, [part]: `0${draft[part]}` }) }}
              onPaste={(e) => { if (paste(e.clipboardData.getData('text'))) e.preventDefault() }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); send(step(draft, part, e.key === 'ArrowUp' ? 1 : -1, { start, max: top })) }
                else if (/^[./\- ]$/.test(e.key) && draft[part]) { e.preventDefault(); focus(at(part, 1)) }
                else if (e.key === 'Backspace' && !draft[part] && at(part, -1)) { e.preventDefault(); focus(at(part, -1)) }
                else if (e.key === 'ArrowLeft' && e.currentTarget.selectionStart === 0 && at(part, -1)) { e.preventDefault(); focus(at(part, -1)) }
                else if (e.key === 'ArrowRight' && e.currentTarget.selectionEnd === e.currentTarget.value.length && at(part, 1)) { e.preventDefault(); focus(at(part, 1)) }
              }}
            />
          </span>
        ))}
        {value && !disabled && <CloseButton size="inline" action="clear" className="ml-1 rounded text-ink-soft hover:bg-muted hover:text-ink pointer-coarse:size-9" label={t('Clear the date')} onClick={clear} />}
      </div>
      {problem && <p role="alert" className="mt-1 text-xs leading-snug text-destructive">{t('Not a real date, so it is not saved')}</p>}
    </div>
  )
}
