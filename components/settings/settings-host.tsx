'use client'
import { lazyPart } from '../lazy'
import { FRAMES } from '../window-frames'

export const SettingsDialog = lazyPart(() => import('./settings-dialog').then((m) => m.SettingsDialog), { rank: 4, name: 'settings', frame: FRAMES.settings })
