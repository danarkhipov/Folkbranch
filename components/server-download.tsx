'use client'
// A file the server makes (the full copy, GEDCOM, the file for relatives), downloaded by the page itself so it can say
// what is happening: the server working, then the bytes coming in, then the file.
import { ACTIONS } from '@/components/ui/actions'
import { Button } from '@/components/ui/button'
import { ExportButton, ExportProgress, useKeptExportStore } from '@/components/ui/export-progress'
import { ask, fetchFile, Refused } from '@/lib/export/download'
import { useWords } from '@/lib/client'
import { saveBlob } from '@/lib/util/download'

/**
 * A file read by the page is held in the browser's memory until it is saved. A copy of the archive larger than this is left
 * to the browser's own download, which writes it to disk as it comes: less to show, but it arrives.
 */
export const holdLimit = (touch: boolean) => (touch ? 300 : 1500) * 1024 * 1024

function byTheBrowser(url: string) {
  const a = document.createElement('a')
  a.href = url
  a.download = ''
  a.click()
}

export function ServerDownload({ id, url, label, estimate, describe, className, ...button }: {
  id: string
  url: string
  label: string
  /** The address answers `?estimate=1` with the file's likely size, to choose who downloads it. */
  estimate?: boolean
  /** More to say about the finished file, from the answer's headers. */
  describe?: (headers: Headers) => string
} & Pick<React.ComponentProps<typeof Button>, 'variant' | 'size' | 'className'>) {
  const { t, lang } = useWords()
  const store = useKeptExportStore(id)
  const preparing = t('The server is preparing the file…')
  const start = () => store.run(async ({ signal, step }) => {
    if (estimate) {
      const { bytes } = await (await ask(`${url}${url.includes('?') ? '&' : '?'}estimate=1`, signal)).json() as { bytes: number }
      if (bytes > holdLimit(matchMedia('(pointer: coarse)').matches)) {
        byTheBrowser(url)
        return { note: t('The file is large, so your browser is downloading it itself. Watch its downloads.') }
      }
    }
    const { blob, name, headers } = await fetchFile(url, { signal, onBytes: (done, total, about) => { if (done || total) step({ label: t('Downloading the file'), done: total ? Math.min(done, total) : done, total, unit: 'bytes', about }) } })
    saveBlob(blob, name)
    return { name, bytes: blob.size, note: describe?.(headers) }
  }, {
    key: id,
    first: { label: preparing },
    // A dropped line is a TypeError from fetch or from the stream; anything else is the server's own reason.
    reason: (e) => (e instanceof TypeError ? t('No connection to the server') : e instanceof Refused || e instanceof Error ? e.message : String(e)),
  })
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <ExportButton {...button} className={className ?? 'self-start'} store={store} id={id} busy={t('Preparing…')} onClick={() => void start()} leading={ACTIONS.download.icon}>{label}</ExportButton>
      <ExportProgress store={store} t={t} lang={lang} />
    </div>
  )
}
