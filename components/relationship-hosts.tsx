'use client'
import dynamic from 'next/dynamic'
import { useSyncExternalStore } from 'react'
import { openTieEditor, useOpenedTie } from './tie-controls'
import type { LinkPanelOpen } from './link-panel'

const TieEditor = dynamic(() => import('./genogram-ties').then(m => m.TieEditor))
const LinkPanel = dynamic(() => import('./link-panel').then(m => m.LinkPanel))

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
