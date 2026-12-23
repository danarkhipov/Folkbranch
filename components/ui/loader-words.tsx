'use client'
// What the loader says while it turns: short phrases about the tree being put together, one after another. They change by a
// CSS animation the server's page already carries (loader-css.ts), so they go on while the page's thread is busy, and they are
// in the reader's language from the first frame, like the loader's name. A screen reader hears only that name ("Loading"):
// a new phrase every two seconds would talk over everything, so the phrases are hidden from it.
import type { CSSProperties } from 'react'
import { cn } from '@/lib/utils'
import { WORDS_AFTER_MS } from './loader-css'

type T = (phrase: string) => string

/** The opening of the app: first what is being done, in its order, then the rest. As many as loader-css.ts counts (WORDS). */
export const openingWords = (t: T) => [
  t('Opening the archive…'), t('Putting the tree together…'), t('Lining up the generations…'), t('Drawing the family ties…'), t('Hanging up the portraits…'),
  t('Growing little branches…'), t('Checking the dates…'), t('Looking for shared ancestors…'), t('Smoothing out the lines…'), t('Working out who is whose cousin…'),
  t('Leafing through the family history…'), t('Dusting off old photos…'), t('Seating the relatives…'), t('Watering the roots…'),
]
/** In a window the mark itself waits 0.3 to 0.4 s; the words come this long after it, so a short wait has none. */
export const WINDOW_WORDS_MS = 500
/** A window that takes long: the same phrases, beginning with those that are not about opening the chart. */
export const windowWords = (t: T) => { const all = openingWords(t); return [...all.slice(10), ...all.slice(5, 10), ...all.slice(0, 5)] }

/** The phrases, one at a time in a block of fixed height. `after`: how long after this is drawn the first one shows. */
export function LoaderWords({ words, after = WORDS_AFTER_MS, className }: { words: string[]; after?: number; className?: string }) {
  return (
    <div className={cn('fb-loader-words', className)} aria-hidden="true" style={{ '--from': `${after}ms` } as CSSProperties}>
      {words.map((w, i) => <span key={w} style={{ '--i': i } as CSSProperties}>{w}</span>)}
    </div>
  )
}
