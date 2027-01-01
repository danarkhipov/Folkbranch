// The owner's "Add event" button over the map. Split from map-view.tsx.
import { useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { api, useApp } from '@/lib/client'
import type { ChronicleSwitches } from '@/lib/chronicle'
import type { ChronicleParts } from './use-map-family'
import { qk } from '@/lib/query-keys'
import { importRetry } from '@/lib/import-retry'
/**
 * The owner can always add an event here. With the chronicle off (as it starts), the first event offers to turn it on,
 * so the button is never a dead end and an event is never saved where nobody can see it.
 */
export function AddEventButton({ switchesOn, parts, setParts, open, onStart }: { switchesOn: boolean | undefined; parts: ChronicleParts | null; setParts: (p: ChronicleParts) => void; open: boolean; onStart: () => void }) {
  const { t, confirm, notify } = useApp()
  const qc = useQueryClient()
  const start = async () => {
    if (!switchesOn) {
      if (!await confirm(t('Turn on the chronicle to add an event?'), t('Turn on and add'), t('The chronicle shows dated events on the map for the people you choose. You can change who sees it in Settings → Map.'), true)) return
      try { qc.setQueryData(qk.chronicleSwitches, await api<ChronicleSwitches>('chronicle', { method: 'PUT', json: { chronicle: true } })) }
      catch { notify(t('Could not save')); return }
    }
    if (!parts) {
      try { setParts(await importRetry(() => import('./map-chronicle-parts'))) } catch { notify(t('This did not load. Check the connection.')); return }
    }
    onStart()
  }
  return (
    <Button type="button" variant="bar" className="map-chronicle-add max-[380px]:!gap-1 max-[380px]:!px-2" aria-label={t('Add event')} title={t('Add event')} aria-haspopup="dialog" aria-expanded={open} onClick={() => void start()}>
      <Plus size={15} aria-hidden="true" /><span className="map-add-long">{t('Add event')}</span><span className="map-add-short max-[340px]:!hidden">{t('Event')}</span>
    </Button>
  )
}
