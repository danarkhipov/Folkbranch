'use client'
import { may } from '@/lib/access/policy'
import { useState } from 'react'
import { Section } from '@/components/ui/section'
import { SwitchRow } from '@/components/ui/switch'
import { useApp } from '@/lib/client'
import { Notice } from '@/components/ui/notice'

/**
 * My own switch for the AI assistant: whether this person's screen has its button and chat. Kept per person on the
 * server, on by default; it changes only what this person sees (agents and the archive's key settings are untouched).
 */
export function AssistantShownChoice() {
  const { t, assistantShown, setAssistantShown } = useApp()
  const [failed, setFailed] = useState(false)
  return (
    <Section title={t('AI assistant')}>
      <SwitchRow title={t('AI assistant')} description={t('Show the AI assistant button and chat. Turn off if you do not use it.')} checked={assistantShown}
        onChange={(on) => { setFailed(false); setAssistantShown(on).catch(() => setFailed(true)) }} />
      {failed && <Notice>{t('Could not save')}</Notice>}
    </Section>
  )
}

/** On the AI screens: a line saying why the button is missing, and where to bring it back. */
export function AssistantHiddenNote() {
  const { t, assistantShown, me } = useApp()
  if (assistantShown || !may(me, 'app.use')) return null
  return <Notice tone="info" boxed data-assistant-hidden>{t('The assistant is hidden. Turn it on in Settings > My account.')} {t('The providers and keys below stay as they are; they do nothing while it is hidden.')}</Notice>
}
