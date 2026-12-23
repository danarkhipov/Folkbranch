'use client'
// The app's logo in the main bar, as a button: it opens a small card with the name and version, a button that checks for a
// newer version, and four links to pages of the website (what's new, install and update, privacy, the site). The description
// of changes lives on the website only. The check runs only when the button is pressed (lib/site-version.ts).
import { Button } from '@/components/ui/button'
import { useState } from 'react'
import { Check, ExternalLink, RefreshCw, WifiOff } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useApp } from '@/lib/client'
import { translate } from '@/lib/i18n'
import { ABOUT } from '@/lib/about-info'
import { checkForUpdate, siteLinks, type UpdateResult } from '@/lib/site-version'
import { Logo } from './logo'

const link = 'flex min-h-8 items-center gap-1.5 rounded px-1 text-[13px] underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--ring)]'

/** The address to check, written into the page by the server (app/layout.tsx): empty hides the button (a demo, an air-gapped install). */
const checkUrl = () => document.querySelector<HTMLMetaElement>('meta[name="folkbranch-update-url"]')?.content ?? ''

/**
 * The card, with whatever opens it: the logo in the main bar, or on a phone (where the bar has no logo) a row of the More menu.
 * `trigger` is one button; the card opens beside it, below the bar on top, above it at the bottom.
 */
export function AboutCard({ trigger, side = 'bottom', align = 'start' }: { trigger: React.ReactNode; side?: 'top' | 'bottom'; align?: 'start' | 'center' | 'end' }) {
  const { t, lang } = useApp()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<UpdateResult | null>(null)
  const url = open ? checkUrl() : ''
  const links = siteLinks(ABOUT.homepage, lang)
  const check = async () => {
    setBusy(true)
    setResult(null)
    setResult(await checkForUpdate(url, ABOUT.version))
    setBusy(false)
  }
  const Icon = result?.kind === 'offline' ? WifiOff : Check
  return (
    <Popover surface="main" open={open} onOpenChange={(o) => { setOpen(o); if (!o) { setResult(null); setBusy(false) } }}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent side={side} align={align} collisionPadding={8} aria-label={t('About Folkbranch')}
        className="about-popover flex w-72 max-w-[calc(100vw-16px)] flex-col gap-2.5 overflow-y-auto p-3 text-sm [max-height:var(--radix-popover-content-available-height)]">
        <div className="flex items-center gap-2">
          <Logo size={28} className="flex-none" />
          <div className="min-w-0">
            <p className="font-serif text-base font-medium leading-tight">Folkbranch</p>
            <p className="text-xs text-ink-soft [overflow-wrap:anywhere]" data-about-version>{translate(lang, 'Version {version}', { version: ABOUT.version })}</p>
          </div>
        </div>
        {url && (
          <div className="flex flex-col gap-1.5">
            <Button type="button" variant="secondary" size="sm" className="self-start" disabled={busy} onClick={() => void check()}>
              <RefreshCw size={14} className={busy ? 'animate-spin' : undefined} aria-hidden /> {busy ? t('Checking…') : t('Check for updates')}
            </Button>
            <p role="status" aria-live="polite" className="min-h-4 text-xs text-ink-soft" data-about-update>
              {result?.kind === 'latest' && <span className="flex items-center gap-1.5"><Icon size={13} aria-hidden /> {t('You have the latest version')}</span>}
              {result?.kind === 'newer' && (
                <span className="flex flex-wrap items-center gap-x-1.5">
                  {translate(lang, 'Version {version} is available', { version: result.version })}
                  <a className="underline underline-offset-2" href={`${links.changelog}#v${result.version.replace(/\./g, '-')}`} target="_blank" rel="noopener noreferrer">{t('See what\'s new')}</a>
                </span>
              )}
              {result?.kind === 'offline' && <span className="flex items-center gap-1.5"><Icon size={13} aria-hidden /> {t('Offline')}</span>}
              {result?.kind === 'failed' && t('Couldn\'t check: try again later')}
            </p>
          </div>
        )}
        <nav aria-label={t('Links')} className="flex flex-col border-t border-border pt-1.5">
          <a className={link} href={links.changelog} target="_blank" rel="noopener noreferrer"><ExternalLink size={13} aria-hidden /> {t('What\'s new')}</a>
          <a className={link} href={links.install} target="_blank" rel="noopener noreferrer"><ExternalLink size={13} aria-hidden /> {t('Install and update')}</a>
          <a className={link} href={links.privacy} target="_blank" rel="noopener noreferrer"><ExternalLink size={13} aria-hidden /> {t('Privacy')}</a>
          <a className={link} href={links.home} target="_blank" rel="noopener noreferrer"><ExternalLink size={13} aria-hidden /> {t('Website')}</a>
        </nav>
      </PopoverContent>
    </Popover>
  )
}

export function AboutLogo({ folded }: { folded: boolean }) {
  const { t } = useApp()
  return (
    <AboutCard trigger={
      <Button type="button" variant="bar" icon className="bar-logo bar-logo-btn flex-none" inert={folded} aria-label={t('About Folkbranch')} aria-haspopup="dialog" title={t('About Folkbranch')}>
        <Logo size={24} />
      </Button>
    } />
  )
}

/** A phone's bar has no logo: "About Folkbranch" is a row of the More menu, and the same card opens above it. */
export function AboutRow() {
  const { t } = useApp()
  return (
    <AboutCard side="top" align="center" trigger={
      <Button type="button" variant="bar" className="about-row" aria-label={t('About Folkbranch')} aria-haspopup="dialog" title={t('About Folkbranch')}>
        <Logo size={16} /> <span className="nav-label">{t('About Folkbranch')}</span>
      </Button>
    } />
  )
}
