'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Section } from '@/components/ui/section'
import { api, useApp } from '@/lib/client'
import { DATE_FORMATS, FORMAT_PATTERN, formatDate, SAMPLE, type DateFormat } from '@/lib/dates-format'

type Choice = DateFormat | 'archive'

/**
 * How dates are shown: a row of choices, each with the same sample date written that way, so nobody has to know what
 * "MM/DD" means. What is stored never changes (files, exports and agents keep YYYY-MM-DD); only the screen does.
 * `own`: a person's own choice, with a first choice to follow the archive's.
 */
export function DateFormatChoice({ own = false }: { own?: boolean }) {
  const { t, dates, dateFormats } = useApp()
  const router = useRouter()
  const [failed, setFailed] = useState(false)
  const current: Choice = own ? dateFormats.mine ?? 'archive' : dateFormats.archive
  const sample = (f: DateFormat) => formatDate(SAMPLE, dates.lang, { format: f })
  const preview = (c: Choice) => sample(c === 'archive' ? dateFormats.archive : c)
  const choices: Choice[] = own ? ['archive', ...DATE_FORMATS] : [...DATE_FORMATS]
  const pick = async (c: Choice) => {
    if (c === current) return
    setFailed(false)
    try {
      if (own) await api('me/date-format', { method: 'PUT', json: { format: c === 'archive' ? null : c } })
      else await api('settings', { method: 'PATCH', json: { dateFormat: c } })
      router.refresh()
    } catch { setFailed(true) }
  }
  // The patterns read the same in every language; the other choices are words.
  const name = (c: Choice) => (c === 'archive' ? t('Same as the archive') : c === 'auto' ? t('Automatic (by language)') : c === 'long' ? t('Written out') : FORMAT_PATTERN[c])
  const title = own ? t('My date format') : t('Date format')
  return (
    <Section title={title} description={own ? t('How you read dates. Only your screen changes; the archive and its files keep YYYY-MM-DD.') : t('How dates are shown to everyone who has not chosen their own. What is stored does not change: files, exports and agents keep YYYY-MM-DD.')}>
      <div role="radiogroup" aria-label={title} data-date-format={own ? 'mine' : 'archive'} className="grid gap-2 @md:grid-cols-2">
        {choices.map((c) => (
          <button key={c} type="button" role="radio" aria-checked={current === c} data-choice={c} onClick={() => void pick(c)}
            className={`flex min-h-11 flex-col rounded-lg border p-2.5 text-left transition-colors ${current === c ? 'border-ink bg-white' : 'border-border hover:border-ink-faint'}`}>
            <b className="font-medium">{name(c)}</b>
            <span className="text-xs tabular-nums text-ink-soft" data-sample>{preview(c)}</span>
          </button>
        ))}
      </div>
      {failed && <p role="alert" className="text-xs text-destructive">{t('Could not save')}</p>}
    </Section>
  )
}
