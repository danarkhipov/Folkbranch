'use client'
import { lazyPart } from './lazy'
import { FRAMES } from './window-frames'
import { useSyncExternalStore } from 'react'
import { openTieEditor, useOpenedTie } from './tie-controls'
import type { LinkPanelOpen } from './link-panel'

// The bars over a chosen line of the chart bring the lists' kit with them: fetched ahead with the windows, not before the chart.
const bars = () => import('./family-line-bar')
export const FamilyLineBar = lazyPart(() => bars().then((m) => m.FamilyLineBar), { rank: 4 })
export const TieLinkbar = lazyPart(() => bars().then((m) => m.TieLinkbar), { rank: 4 })

const TieEditor = lazyPart(() => import('./genogram-ties').then(m => m.TieEditor), { rank: 18, name: 'tie', frame: FRAMES.tie })
const LinkPanel = lazyPart(() => import('./link-panel').then(m => m.LinkPanel), { rank: 19, name: 'tie', frame: 'none' })

/** The one place the relationship editor is shown: mounted once in the app. */
export function TieEditorHost() {
  const open = useOpenedTie()
  if (!open) return null
  const { serial: key, ...rest } = open
  return <TieEditor key={key} {...rest} onClose={() => openTieEditor(null)} />
}

let opened: (LinkPanelOpen & { serial: number }) | null = null
let serial = 0
const listeners = new Set<() => void>()
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } }

/** Opens the card over the chart, or closes it with null. */
export function openLinkPanel(next: LinkPanelOpen | null) {
  opened = next && { ...next, serial: ++serial }
  for (const fn of listeners) fn()
}

/** The one place the card is shown: mounted once in the app. */
export function LinkPanelHost() {
  const open = useSyncExternalStore(subscribe, () => opened, () => null)
  if (!open) return null
  const { serial: key, ...rest } = open
  return <LinkPanel key={key} {...rest} onClose={() => openLinkPanel(null)} />
}
