import { api } from '@/lib/client'
import { qk } from '@/lib/query-keys'
import { STATS_CONSENT } from '@/lib/release-flags'
import type { WindowData } from './warm-windows'

/** What the settings of someone who runs the server read as they open. */
export const ownerSetup: WindowData[] = [
  { queryKey: qk.setup, queryFn: () => api('setup/status') },
  ...(STATS_CONSENT ? [{ queryKey: qk.stats, queryFn: () => api('stats'), staleTime: 60_000 }] : []),
]
