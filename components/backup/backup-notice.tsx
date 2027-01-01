'use client'
// The reminder that there is no full copy on another disk, and what it shares with the copy's settings (../full-backup.tsx).
// Apart from them: the reminder is part of the app's first screen, the settings are not.
import { useEffect, useEffectEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, useT } from '@/lib/client'
import { qk } from '@/lib/query-keys'
import type { fullStatus } from '@/lib/ops/offsite'
import { hideToast, showToast } from '@/components/ui/toast'

type Status = Awaited<ReturnType<typeof fullStatus>>
export function useFullBackup() {
  const client = useQueryClient()
  const query = useQuery({ queryKey: qk.fullBackup, queryFn: () => api<Status>('backups/full'), refetchInterval: 300000 })
  const change = useMutation({
    gcTime: 0,
    mutationFn: (json: { action: 'save' | 'later' | 'stop'; folder?: string; password?: string | null }) => api<Status>('backups/full', { method: 'POST', json }),
    onSuccess: data => client.setQueryData(qk.fullBackup, data),
  })
  return { ...query, change }
}

export function BackupNotice({ open }: { open: () => void }) {
  const { data, change: { mutate } } = useFullBackup()
  const t = useT()
  const go = useEffectEvent(open)
  useEffect(() => {
    if (!data || (!data.problem && data.last && !data.same)) return
    const id = 'full-backup'
    const timer = setTimeout(() => showToast({
      id, text: data.problem ? t('Full copy failed. Check the folder and free space.') : t('No full copy on another disk yet.'),
      variant: data.problem ? 'warning' : 'info', duration: null, ambient: true,
      actions: [{ label: t('Settings'), run: () => go() }, { label: t('Later'), run: () => mutate({ action: 'later' }) }],
    }), Math.max(8000, (data.later ?? 0) - Date.now()))
    return () => { clearTimeout(timer); hideToast(id) }
  }, [data, mutate, t])
  return null
}
