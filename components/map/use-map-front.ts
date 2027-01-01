'use client'
// The chronicle beside the family: a front page on the left from 1100 px, a card inside the bar below that. Both show the
// entries going on in the year shown, framing ones first; the chip in the bar names the first of them.
import { useMemo, useState } from 'react'
import { may } from '@/lib/access/policy'
import { appAtLeast, useAppAtLeast } from '@/lib/app-box'
import type { useApp } from '@/lib/client'
import { byStanding, entryBounds, entryFade, entryMoment, pickText, type Entry, type Shape } from '@/lib/chronicle'
import { personName } from '@/lib/types'
import type { ArticleActions } from './chronicle-card'
import type { BarEra } from './map-timeline-bar'
import { insets } from './map-view-support'
import { useMapStory } from './use-map-story'

type App = ReturnType<typeof useApp>
type Story = Parameters<typeof useMapStory>[0]

export interface FrontInput {
  app: Pick<App, 't' | 'lang' | 'archiveLang' | 'me' | 'byId' | 'focus'>
  entries: Entry[]
  shapes: Map<string, Shape>
  sideOpen: boolean
  cardOpen: boolean
  follow: (id: string) => void
  /** What the story of an entry drives on the map. */
  story: Omit<Story, 'chronicleOpen' | 'entries'>
}

export function useChronicleFront({ app, entries, shapes, sideOpen, cardOpen, follow, story: input }: FrontInput) {
  const { t, lang, archiveLang, me, byId, focus } = app
  const { engineRef, stateRef, clock, followKey } = input
  const ordered = useMemo(() => [...entries].sort(byStanding), [entries])
  const barEras = useMemo<BarEra[]>(() => ordered.map((e) => ({ key: e.key, from: e.fromYear, to: e.toYear, title: pickText(e.title, lang, archiveLang), lead: e.lead })), [ordered, lang, archiveLang])
  const [chronicleOpen, setChronicleOpen] = useState(false)
  const [editingChronicle, setEditingChronicle] = useState<{ key: string | null } | null>(null)
  const wide1360 = useAppAtLeast(1360)
  if (chronicleOpen && (sideOpen || (cardOpen && !wide1360))) setChronicleOpen(false)
  /** An entry's headline: the moment goes inside it, and the camera frames its shape with the relatives it names. */
  const goToEntry = (entry: Entry) => {
    const e = engineRef.current
    if (!e) return
    e.follow.release()
    if (entryFade(entry, clock.at.current) < 0.99) clock.seek(entryMoment(entry), true)
    const shape = shapes.get(entry.key), box = shape && entryBounds(shape)
    const points: [number, number][] = box ? [box[0], box[1]] : []
    for (const l of entry.people) {
      const at = stateRef.current.positions.get(l.personId)
      if (at) {
        const center = box ? (box[0][1] + box[1][1]) / 2 : at.lon
        points.push([at.lat, at.lon + 360 * Math.round((center - at.lon) / 360)])
      }
    }
    if (!points.length) return
    const room = insets(e.map)
    e.map.flyToBounds(points, { paddingTopLeft: [room.left, room.top], paddingBottomRight: [room.right, room.bottom], maxZoom: 7, duration: 0.8, animate: !matchMedia('(prefers-reduced-motion: reduce)').matches })
  }
  const { story, setStory, storying } = useMapStory({ ...input, entries, chronicleOpen })
  const chronicleActions: ArticleActions = {
    onHeadline: goToEntry,
    story,
    onStory: (x) => { if (x) goToEntry(x); else if (followKey) focus(null, { center: false }); setStory(x?.key ?? null) },
    // A relative's line: the moment goes to the line's year and the map follows them.
    onPerson: (id, year) => { if (year !== undefined) clock.seek(year, true); if (!appAtLeast(1360)) setChronicleOpen(false); follow(id) },
    onHover: (id) => engineRef.current?.people.highlight(id),
    personFor: (id) => byId.get(id),
    nameOf: (id) => { const p = byId.get(id); return (p && personName(p)) || t('No name') },
    ...(may(me, 'chronicle.form') ? { onEdit: (entry: Entry) => setEditingChronicle({ key: entry.key }) } : {}),
  }
  return { ordered, barEras, chronicleOpen, setChronicleOpen, editingChronicle, setEditingChronicle, wide1360, story, storying, actions: chronicleActions }
}
