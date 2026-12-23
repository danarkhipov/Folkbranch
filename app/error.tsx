'use client'
import { RetryScreen } from '@/components/retry-screen'
import { useEffect } from 'react'
import { statsSeen } from '@/lib/stats-seen'
import { checkNewBuild, isStaleChunk } from '@/lib/sync/version'

export default function Error({ error, reset }: { error: Error; reset: () => void }) {
  // A file of this page's build did not load: ask whether it was an update, and reload once the server answers.
  if (isStaleChunk(error)) void checkNewBuild()
  useEffect(() => { if (!isStaleChunk(error)) statsSeen({ error: 'screen' }) }, [error])
  return <RetryScreen onRetry={isStaleChunk(error) ? () => location.reload() : reset} />
}
