'use client'
// The daily summary as it is: the very JSON, where it goes and the page that lists every field. Shared by the question and Settings.
import { useTr } from '@/lib/client'
import type { Lang } from '@/lib/types'

export function StatsPayloadView({ lang, payload, url, docs }: { lang: Lang; payload: unknown; url: string | null; docs: string }) {
  const t = useTr(lang)
  return (
    <>
      {/* It scrolls in its own box, both ways, so neither the screen nor the dialog grows with it. */}
      <pre tabIndex={0} dir="ltr" className="min-h-0 max-w-full flex-1 overflow-auto rounded-lg border border-border bg-muted/50 p-2.5 text-left text-xs leading-snug">{JSON.stringify(payload, null, 2)}</pre>
      <p className="break-anywhere text-xs text-ink-soft">{t('Sent to')} {url}</p>
      <a className="inline-flex min-h-11 items-center self-start text-xs underline" href={docs} target="_blank" rel="noreferrer">{t('Read what is sent and why')}</a>
    </>
  )
}
