'use client'
import { useState, type ComponentProps } from 'react'
import dynamic from 'next/dynamic'

const SettingsLazy = dynamic(() => import('./settings-dialog').then((m) => m.SettingsDialog), { ssr: false })
type Props = ComponentProps<typeof SettingsLazy>
/** The dialog itself once its code has come (it is fetched while the chart is looked at): a lazy component still takes a render to resolve, and the window's first frame waits for it. */
let loaded: typeof SettingsLazy | null = null
export const loadSettings = () => import('./settings-dialog').then((m) => { loaded = m.SettingsDialog })

/** Settings, drawn at once when its code is already here. It is mounted afresh each time it opens. */
export function SettingsDialog(props: Props) {
  const [Dialog] = useState(() => loaded ?? SettingsLazy)
  return <Dialog {...props} />
}
