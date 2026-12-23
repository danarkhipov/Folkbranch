'use client'
// The one question about the daily summary, on a screen of its own: the last step of setting an archive up, and once on
// the next visit to an archive set up before. Two buttons that look alike, nothing chosen beforehand, and the message
// itself to read before answering. Nothing is sent until one of them is pressed.
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { api, useTr } from '@/lib/client'
import { setPageLang } from '@/lib/languages'
import type { StatsAsk } from '@/lib/stats'
import type { Lang } from '@/lib/types'
import { card, shell } from './auth-screens'
import { Logo } from './logo'
import { StatsPayloadView } from './stats-payload'

export function StatsConsent({ lang, ask }: { lang: Lang; ask: StatsAsk }) {
  const t = useTr(lang)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [shown, setShown] = useState(false)
  // The page itself is built before the reader's language is known (as on the sign-in screens).
  useEffect(() => { setPageLang(lang) }, [lang])
  const answer = async (on: boolean) => {
    setBusy(true)
    setError('')
    try {
      await api('stats', { method: 'PUT', json: { on } })
      location.reload()
    } catch (e) {
      setBusy(false)
      setError((e as Error).message)
    }
  }
  return (
    <main className={shell}>
      <div className={card} data-test="stats-consent">
        <div className="flex items-center gap-2 font-serif text-lg font-medium"><Logo size={32} /> Folkbranch</div>
        <h1 className="font-serif text-2xl font-medium text-balance">{t('Help make Folkbranch better')}</h1>
        {ask.extended && <p className="rounded-lg bg-muted px-3 py-2 text-sm" data-test="stats-extended">{t('We added a few fields to the summary, so we are asking once more.')}</p>}
        <p className="text-sm">{t('We want to know which features people use, and what is not needed or does not work. If you agree, the app sends a short summary once a day on its own. You will not notice it.')}</p>
        <p className="text-sm font-medium">{t('Names, photos, documents, stories and everything else in your tree are never sent.')}</p>
        {/* The same look and the same room for both: neither answer is the one the screen leans to. */}
        <div className="mt-1 grid grid-cols-2 gap-3">
          {[true, false].map((on) => (
            <Button key={String(on)} type="button" variant="secondary" size="lg" className="h-auto min-h-12 w-full whitespace-normal px-3 py-2 text-center leading-snug" disabled={busy} onClick={() => answer(on)}>
              {on ? t('Yes, I’ll help') : t('No, thanks')}
            </Button>
          ))}
        </div>
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        <div className="flex flex-col items-center text-center text-xs text-ink-soft">
          <Button type="button" variant="link" size="sm" className="min-h-11" aria-haspopup="dialog" onClick={() => setShown(true)}>{t('See what is sent')}</Button>
          <Dialog open={shown} onOpenChange={setShown}>
            <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-3 overflow-hidden">
              <DialogTitle className="pr-10 font-serif text-lg font-medium">{t('What is sent')}</DialogTitle>
              <DialogDescription className="text-xs text-ink-soft">{t('This is what would be sent today. Nothing else is sent.')}</DialogDescription>
              <StatsPayloadView lang={lang} payload={ask.payload} url={ask.url} docs={ask.docs} />
            </DialogContent>
          </Dialog>
          <p>{t('Change it any time in Settings')}</p>
        </div>
      </div>
    </main>
  )
}
