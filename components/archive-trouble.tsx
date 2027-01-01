import { Logo } from '@/components/logo'
import { TROUBLE_WORDS, type ArchiveTrouble } from '@/lib/archive-trouble'
import { translate } from '@/lib/i18n'
import type { Lang } from '@/lib/types'

/** Drawn on the server, with no script and nothing from the archive: all there is to show when it cannot be opened. */
export function ArchiveTroubleScreen({ reason, lang }: { reason: ArchiveTrouble; lang: Lang }) {
  const [what, todo] = TROUBLE_WORDS[reason]
  return (
    <main className="canvas !overflow-auto !cursor-default !touch-auto grid min-h-dvh place-items-center p-4">
      <div className="float flex w-full max-w-md flex-col items-center gap-3 p-6 text-center">
        <Logo size={40} />
        <h1 className="font-serif text-xl font-medium">{translate(lang, 'The archive cannot be opened')}</h1>
        <p className="text-sm">{translate(lang, what)}</p>
        <p className="text-sm text-ink-soft">{translate(lang, todo)}</p>
        {/* A whole new request, not a move within the app: the server has to look at the archive again. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="bar-btn border border-border">{translate(lang, 'Try again')}</a>
      </div>
    </main>
  )
}
