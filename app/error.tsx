'use client'
import { RetryScreen } from '@/components/retry-screen'
import { isStaleChunk, setUpdateState } from '@/lib/sync/version'

export default function Error({ error, reset }: { error: Error; reset: () => void }) {
  // A file of this page's build is gone after an update: the page reloads into the new one (what was typed is on this device).
  if (isStaleChunk(error)) setUpdateState('stale')
  return <RetryScreen onRetry={isStaleChunk(error) ? () => location.reload() : reset} />
}
