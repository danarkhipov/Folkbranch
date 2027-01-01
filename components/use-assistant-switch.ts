'use client'
// The assistant on this person's screen: their own switch, and opening or closing its panel (also by Ctrl+J; Ctrl+K is
// search). Split from family-app.tsx.
import { useCallback, useEffect, useRef, useState } from 'react'
import { may } from '@/lib/access/policy'
import { api } from '@/lib/client'
import { selectPerson } from '@/lib/selection'
import type { Me } from '@/lib/types'
import { closed, type Panels } from './use-panels'

/** Below this, the chat and the card do not fit side by side. */
export const NARROW = 1000

export function useAssistantSwitch({ me, preferred, panels, clearPath }: { me: Me; preferred: boolean; panels: Panels; clearPath: () => void }) {
  const { setSide, setWin } = panels
  // Mounted on first use and kept, so the conversation survives closing the panel.
  const [used, setUsed] = useState(false)
  // The person's own switch for the assistant (Settings > My account): off, nothing of it is drawn, loaded or asked of the server.
  const [picked, setPicked] = useState(preferred)
  const aiOn = picked && may(me, 'assistant.use')
  const setAssistantShown = useCallback(async (on: boolean) => {
    setPicked(on)
    if (!on) { setSide((s) => (s === 'assistant' ? null : s)); setUsed(false) }
    try { await api('me/assistant-shown', { method: 'PUT', json: { on } }) } catch (e) { setPicked(!on); throw e }
  }, [setSide])
  const aiOnRef = useRef(aiOn)
  useEffect(() => { aiOnRef.current = aiOn }, [aiOn])
  const toggle = useCallback(() => {
    if (!aiOnRef.current) return
    setWin((now) => closed('settings')(closed('search')(now)))
    setUsed(true)
    // A narrow window holds one panel at a time.
    if (window.innerWidth < NARROW) selectPerson(null)
    clearPath()
    setSide((s) => (s === 'assistant' ? null : 'assistant'))
  }, [setSide, setWin, clearPath])
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSide(null)
        setWin((now) => (now === 'search' ? null : 'search'))
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j' && aiOnRef.current) {
        e.preventDefault()
        toggle()
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [setSide, setWin, toggle])
  return { aiOn, used, toggle, setAssistantShown }
}
