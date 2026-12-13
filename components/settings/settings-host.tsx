'use client'
import dynamic from 'next/dynamic'

export const SettingsDialog = dynamic(() => import('./settings-dialog').then((m) => m.SettingsDialog), { ssr: false })
