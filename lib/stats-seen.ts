// The page's side of the daily summary (lib/stats-marks.ts): a section opened, or a screen that broke. A fixed word, at
// most once a day from a page, and only to this server, which keeps the date alone and only if the owner agreed.
import { STATS_CONSENT } from '@/lib/release-flags'
import { api } from './client'

const told = new Set<string>()

export function statsSeen(what: { used?: 'genogram' | 'map' | 'print'; error?: 'screen' }) {
  // The demo has nobody to count, and in the browser demo no server either.
  if (!STATS_CONSENT || typeof document === 'undefined' || document.querySelector('[data-demo-banner]')) return
  const key = `${new Date().toISOString().slice(0, 10)} ${JSON.stringify(what)}`
  if (told.has(key)) return
  told.add(key)
  // Not worth a word to anyone when it does not arrive.
  api('stats/seen', { method: 'POST', json: what }).catch(() => {})
}
