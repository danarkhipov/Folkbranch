'use client'
import { useState } from 'react'
import { useApp } from '@/lib/client'
import { Button } from '@/components/ui/button'
import { Section } from '@/components/ui/section'
import { prepareSession } from '../offline-session'

export function OfflineTools() {
  const { t, lang } = useApp()
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'failed'>('idle')
  return (
    <Section title={t('Prepare this tab for offline use')} description={t('Keep this tab open to use the tree and map without a connection. Open the pages and photos you need first. Reloading requires a connection.')}>
      <Button type="button" variant="secondary" disabled={state === 'loading' || state === 'ready'} onClick={async () => {
        setState('loading')
        try { await prepareSession(lang); await import('../page-editor'); setState('ready') } catch { setState('failed') }
      }}>
        <span aria-live="polite">{state === 'loading' ? t('Loading') : state === 'ready' ? t('Done') : state === 'failed' ? t('Try again') : t('Download')}</span>
      </Button>
    </Section>
  )
}
