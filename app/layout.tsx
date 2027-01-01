import type { Metadata, Viewport } from 'next'
import { headers } from 'next/headers'
import './vendor-styles'
import './globals.css'
import { Providers } from '@/components/providers'
import { viewerLang, langDef } from '@/lib/languages'
import { archiveLang } from '@/lib/ops/settings'
import { demoOn } from '@/lib/demo-mode'
import { DemoShell } from '@/components/demo-banner'
import { updateUrl } from '@/lib/site-version'
import { LOADER_CSS } from '@/components/ui/loader-css'
import { PROGRESS_CSS, PROGRESS_JS } from '@/components/ui/loader-progress'
import { archiveTrouble } from '@/lib/db'
import { ArchiveTroubleScreen } from '@/components/archive-trouble'

export const metadata: Metadata = { title: 'Folkbranch', applicationName: 'Folkbranch', robots: { index: false, follow: false } }
export const viewport: Viewport = { themeColor: '#f7f3ea' }

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const h = await headers()
  // Without the archive there is nothing to draw but what is wrong and what to do; its language is not known either.
  const trouble = archiveTrouble()
  if (trouble) {
    const lang = viewerLang(h.get('cookie'), h.get('accept-language'), 'en')
    return <html lang={lang} dir={langDef(lang).dir}><body><ArchiveTroubleScreen reason={trouble} lang={lang} /></body></html>
  }
  const archive = archiveLang()
  const lang = viewerLang(h.get('cookie'), h.get('accept-language'), archive)
  // The archive keeps its own language for its data, whatever the viewer reads the interface in.
  return (
    <html lang={lang} dir={langDef(lang).dir} data-archive-lang={archive}>
      {/* The loader's look, inline: the mark turns on the first frame, with no file to wait for. */}
      <head>
        {/* Where the About card's "Check for updates" asks: empty hides the button (a public demo, an install with no outside access). */}
        <meta name="folkbranch-update-url" content={demoOn() ? '' : updateUrl()} />
        <style id="fb-loader-css" dangerouslySetInnerHTML={{ __html: LOADER_CSS }} />
        {/* And how far the opening has come: counted from the first frame, while the app's own files are still on their way. */}
        <style id="fb-progress-css" dangerouslySetInnerHTML={{ __html: PROGRESS_CSS }} />
        <script id="fb-progress-js" dangerouslySetInnerHTML={{ __html: PROGRESS_JS }} /></head>
      <body spellCheck={false}><Providers>{demoOn() ? <DemoShell lang={lang}>{children}</DemoShell> : children}</Providers></body>
    </html>
  )
}
