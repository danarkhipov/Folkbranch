'use client'
// Who the map is following, over the track: their face, name and years, the card to open, and the way out. Someone
// with nothing placed yet is still named here, with what the map is missing, rather than the whole family shown.
// When the person followed is an ancestor of the line's end, a two-way choice: their own life, or the line of
// descent from them down to the end; in line mode the chip says the line in a few words.

import { useApp } from '@/lib/client'
import { Button } from '@/components/ui/button'
import { Segmented } from '@/components/ui/segmented'
import type { Person } from '@/lib/types'
import { Portrait } from './portrait'
import { ActionIcon } from '@/components/ui/action-button'

export interface ChipLine {
  /** Following the line now, or offered it. */
  on: boolean
  /** The choice's words: "Line to you", or "Line → <name>". */
  choice: string
  onChange: (on: boolean) => void
  /** In line mode: "6 generations · 1838–now", and how many in the line are not on the map (opens the list). */
  summary?: string
  notOnMap?: { count: number; words: string; onShow: () => void }
}

export interface FollowChipProps {
  name: string; person: Person; years: string
  /** Along a line, where it ends ("you", or a name): kept whole after the arrow while the name gives way. */
  to?: string | null
  /** Why they are not on the map yet ("Birth — place unknown"), or null when they are. */
  missing: string | null
  cardOpen: boolean
  onOpen: () => void
  onStop: () => void
  line?: ChipLine | null
}

export function FollowChip({ name, person, years, to, missing, cardOpen, onOpen, onStop, line }: FollowChipProps) {
  const { t } = useApp()
  return (
    <div role="group" aria-label={`${t('Following')}: ${name}${to ? ` → ${to}` : ''}`} className={`map-chip flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1${line?.on ? ' lining' : ''}`}>
      <Portrait person={person} lazy={false} className="map-place-face" />
      <span className="map-chip-who flex min-w-0 flex-col leading-tight">
        <span className="flex min-w-0 font-serif text-base text-ink"><span className="min-w-0 line-clamp-2 break-words" title={name}>{name}</span>{to && <span className="flex-none whitespace-pre"> → {to}</span>}</span>
        {line?.on
          ? <span className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 text-sm tabular-nums text-ink-soft">
              <span className="truncate">{line.summary}</span>
              {line.notOnMap && line.notOnMap.count > 0 && <Button type="button" variant="link" className="map-chip-gaps decoration-dotted" onClick={line.notOnMap.onShow}>{line.notOnMap.words}</Button>}
            </span>
          : years && <span className="truncate text-sm tabular-nums text-ink-soft">{years}</span>}
        {missing !== null && <span className="line-clamp-2 text-sm text-ink-soft">{t('Not on the map yet')}{missing && `: ${missing}`}</span>}
      </span>
      {line && (
        <Segmented className="map-chip-mode flex-none" label={t('What to follow')} value={line.on ? 'on' : 'off'} onChange={(v) => line.onChange(v === 'on')} options={[{ value: 'off', label: t('Their life') }, { value: 'on', label: line.choice }]} />
      )}
      <span className="map-chip-acts flex flex-none items-center gap-1">
        {!cardOpen && <Button type="button" variant="bar" className="flex-none" onClick={onOpen}>{t('Open')}</Button>}
        <Button type="button" variant="bar" icon className="flex-none" aria-label={t('Stop following')} title={t('Stop following')} onClick={onStop}><ActionIcon action="stop" size={15} /></Button>
      </span>
    </div>
  )
}
