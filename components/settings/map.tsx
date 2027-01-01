'use client'
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Section } from '@/components/ui/section'
import { SwitchRow } from '@/components/ui/switch'
import { api, useT } from '@/lib/client'
import type { ChronicleSwitches } from '@/lib/chronicle'
import { ChoiceGroup, ChoiceCard } from '@/components/ui/choice-card'
import { qk } from '@/lib/query-keys'
import { Notice } from '@/components/ui/notice'

type Show = 'owner' | 'all'
const KEY = qk.chronicleSwitches

/** The owner's switches for what agents write about the times around the family: shapes on the map, words beside it. */
export function MapSettings() {
  const t = useT()
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: KEY, queryFn: () => api<ChronicleSwitches>('chronicle/switches') })
  const [failed, setFailed] = useState(false)
  if (!data) return null
  // Shown at once; the map follows when the answer is in, and a refusal puts the switch back.
  const set = async (change: Partial<Pick<ChronicleSwitches, 'history' | 'chronicle' | 'show'>>) => {
    setFailed(false)
    qc.setQueryData<ChronicleSwitches>(KEY, (d) => (d ? { ...d, ...change } : d))
    try {
      qc.setQueryData(KEY, await api<ChronicleSwitches>('chronicle', { method: 'PUT', json: change }))
    } catch {
      setFailed(true)
    }
    await qc.invalidateQueries({ queryKey: qk.chronicle })
  }
  const show: Show = data.show === 'all' ? 'all' : 'owner'
  const who: [Show, string, string][] = [
    ['owner', t('You and the editors'), t('Readers and people with a link do not see entries')],
    ['all', t('Everyone with access'), t('Editors, readers and share links, each without the relatives hidden from them')],
  ]
  return (
    <div className="flex min-w-0 max-w-xl flex-col gap-7 text-sm">
      <Section title={t('On the family map')}>
        <SwitchRow title={t('History on the map')} description={t('Historical zones, routes and places on the map.')} checked={data.history} onChange={(history) => set({ history })} />
        <SwitchRow title={t('Chronicle')} description={t('Entries and dates beside the map.')} checked={data.chronicle} onChange={(chronicle) => set({ chronicle })} />
        {data.entries === 0 && <p className="text-xs text-ink-soft">{data.chronicle ? t('No entries yet. Add one from the map.') : t('Turn on Chronicle to add an entry from the map.')}</p>}
      </Section>
      <Section title={t('Who sees it')}>
          <ChoiceGroup label={t('Who sees it')} value={show} onChange={(value) => set({ show: value as typeof show })}>
            {who.map(([value, title, about]) => <ChoiceCard key={value} value={value} title={title} description={about} />)}
          </ChoiceGroup>
      </Section>
      {failed && <Notice>{t('Could not save')}</Notice>}
    </div>
  )
}
