// The chip in the timeline bar: who the map follows, the line of descent, and the card's keyboard hand-over. Split from map-view.tsx.
import { useEffect, useMemo, useState } from 'react'
import { useApp } from '@/lib/client'
import { peopleWords } from '@/lib/names'
import { bearerAt, type Thread } from '@/lib/map-line'
import { generationWords } from '@/lib/map-scrub'
import type { MapTimeline, Track } from '@/lib/map-timeline'
import { lifeYears, personName } from '@/lib/types'
import { FollowChip } from './map-follow-chip'
import { missingFor, type Followed } from './map-view-support'
import type { useStoryClock } from './map-clock'
interface Parts {
  who: Followed | null; thread: Thread | null; line: { ids: string[] } | null; offered: { ids: string[]; you: boolean } | null
  setLine: (anc: string | null) => void; focusTrack: Track | null; data: MapTimeline; nameOf: (id: string) => string; faceFor: (id: string) => string
  cardOpen: boolean; onCard: (open: boolean) => void; clock: ReturnType<typeof useStoryClock>; isSuccess: boolean
}

export function useMapChip({ who, thread, line, offered, setLine, focusTrack, data, nameOf, faceFor, cardOpen, onCard, clock, isSuccess }: Parts) {
  const { t, lang, dates, byId, focus, focusId } = useApp()
  // The keyboard goes with the card: into it when "Open" is pressed (the button goes away), back to "Open" after.
  // Along a line, "Open" opens whoever carries it now; the line holds, since they are in it.
  const openCard = () => {
    if (thread) { const now = bearerAt(thread, clock.at.current); if (now && now !== focusId) focus(now) }
    onCard(true)
    let tries = 0
    const find = () => { const a = document.querySelector<HTMLElement>('aside.panel'); if (a) a.focus({ preventScroll: true }); else if (tries++ < 90) requestAnimationFrame(find) }
    requestAnimationFrame(find)
  }
  useEffect(() => {
    if (cardOpen || !who) return
    const raf = requestAnimationFrame(() => { if (document.activeElement === document.body) document.querySelector<HTMLElement>('.map-chip-acts button')?.focus({ preventScroll: true }) })
    return () => cancelAnimationFrame(raf)
  }, [cardOpen]) // eslint-disable-line react-hooks/exhaustive-deps
  const unfollow = () => {
    setLine(null)
    focus(null)
    requestAnimationFrame(() => document.querySelector<HTMLElement>('.map-track')?.focus({ preventScroll: true }))
  }
  // The two-way choice: their own life, or the line from them down to the end. Their life is the ancestor's.
  const chooseLine = (on: boolean) => {
    const anc = line?.ids[0] ?? focusId
    if (!anc) return
    if (on) setLine(anc)
    else { setLine(null); if (focusId !== anc) focus(anc, { center: false }) }
  }
  const [gapsOpen, setGapsOpen] = useState(false)
  const lineGapIds = useMemo(() => (line ? new Set(line.ids.filter((id) => !byId.get(id)?.hidden && !data.tracks.some((x) => x.personId === id))) : null), [line, data, byId])
  // The chip: the person followed, or, when they have nothing placed yet, what the map is missing for them; along a
  // line, the line in a few words.
  const chipPerson = who ? byId.get(who.ids[0]) : undefined
  const missing = !chipPerson || focusTrack || line ? null : missingFor(data, chipPerson.id, t)
  const endName = offered ? (offered.you ? t('you') : nameOf(offered.ids.at(-1)!)) : ''
  const nowYear = new Date().getFullYear()
  const chipLine = offered && {
    on: !!line,
    choice: offered.you ? t('Line to you') : `${t('Line')} → ${endName}`,
    onChange: chooseLine,
    summary: thread ? `${generationWords(offered.ids.length, lang)} · ${Math.floor(thread.start)}–${thread.end >= nowYear ? t('now') : thread.end}` : line ? t('Nobody in this line is on the map yet') : undefined,
    notOnMap: lineGapIds?.size ? { count: lineGapIds.size, words: `${peopleWords(lineGapIds.size, lang)} ${t('not on the map')}`, onShow: () => setGapsOpen(true) } : undefined,
  }
  const chip = chipPerson && isSuccess && (
    <FollowChip name={personName(chipPerson) || t('No name')} to={line ? endName : null} face={faceFor(chipPerson.id)} years={lifeYears(chipPerson, '?', t('now'), dates)}
      missing={missing} cardOpen={cardOpen} onOpen={openCard} onStop={unfollow} line={chipLine || null} />
  )

  return { chip, gapsOpen, setGapsOpen, lineGapIds }
}
