'use client'
// What the window of the chart's look has to say about a choice, in one line of a fixed height that is always there: nothing
// above it moves when something is said, whatever the language. One thing at a time, the weightiest; the line opens a list
// with all of it, in full.
import { ChevronUp, Lightbulb } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { ChartLook, LookNote } from '@/lib/chart-look'
import { useApp } from '@/lib/client'

/** Marks a phrase the translation tables must have: the words are looked up where they are shown. */
const i18n = (phrase: string) => phrase
const NOTES: Record<LookNote['id'], { short: string; full: string }> = {
  'curves-on-grid': { short: i18n('Curves argue with the squares.'), full: i18n('Curves argue with the squares of the paper. Sharp corners go along them.') },
  'grey-on-grid': { short: i18n('Grey lines get lost among the squares.'), full: i18n('Grey lines are easily lost among the squares. Ink is easier to see.') },
  'line-darker': { short: i18n('The lines were made a little darker.'), full: i18n('On this paper the lines were made a little darker, so they can be seen.') },
  'union-darker': { short: i18n('The marriage line was made a little darker.'), full: i18n('On this paper the marriage line was made a little darker, so it can be seen.') },
  'frame-darker': { short: i18n('The frame was made a little darker.'), full: i18n('On this paper the frame was made a little darker, so it can be seen.') },
}

export function LookHint({ notes, rest, onFix }: { notes: LookNote[]; /** Said when there is nothing to advise. */ rest: string; onFix: (patch: Partial<ChartLook>) => void }) {
  const { t } = useApp()
  const first = notes[0], fixes = notes.filter((n) => n.fix)
  const full = (n: LookNote) => t(NOTES[n.id].full)
  return (
    <div data-look="hint" data-hint-id={first?.id} className="flex h-11 flex-none items-center gap-2">
      <div role="status" className="min-w-0 flex-1">
        {first ? (
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="bare" className="flex h-11 w-full items-center gap-2 text-left" title={full(first)} aria-label={`${full(first)}${notes.length > 1 ? ` +${notes.length - 1}` : ''}`}>
                <Lightbulb size={16} className="flex-none text-ink-soft" aria-hidden />
                <span className="line-clamp-2 min-w-0 flex-1 text-xs leading-4 text-ink">{t(NOTES[first.id].short)}</span>
                {notes.length > 1 ? <span className="flex-none text-xs text-ink-soft tabular-nums">+{notes.length - 1}</span> : <ChevronUp size={14} className="flex-none text-ink-soft" aria-hidden />}
              </Button>
            </PopoverTrigger>
            <PopoverContent side="top" align="start" className="flex w-[min(20rem,calc(100vw-2rem))] flex-col gap-3 p-3 text-sm">
              {notes.map((n) => (
                <div key={n.id} data-look-note={n.id} className="flex items-center gap-3">
                  <p className="min-w-0 flex-1 text-xs leading-snug text-ink">{full(n)}</p>
                  {n.fix && <Button variant="secondary" size="sm" className="flex-none" onClick={() => onFix(n.fix!)}>{t('Set it right')}</Button>}
                </div>
              ))}
              {fixes.length > 1 && <Button variant="primary" onClick={() => onFix(Object.assign({}, ...fixes.map((n) => n.fix)))}>{t('Set it all right')}</Button>}
            </PopoverContent>
          </Popover>
        ) : <p className="line-clamp-2 text-xs leading-4 text-ink-soft">{rest}</p>}
      </div>
      {first?.fix && <Button variant="secondary" size="sm" className="flex-none" data-look="fix" onClick={() => onFix(first.fix!)}>{t('Set it right')}</Button>}
    </div>
  )
}
