'use client'
import { Button } from '@/components/ui/button'
import { useApp } from '@/lib/client'
import { percent, type Upload } from '@/lib/upload'

/** One file on its way: its picture, how far it has got, and a way to stop it. */
export function UploadRow({ upload }: { upload: Upload }) {
  const { t } = useApp()
  const done = percent(upload)
  const which = upload.count > 1 ? ` ${upload.index} ${t('of')} ${upload.count}` : ''
  // All sent, not yet answered: the server is making the smaller sizes.
  const words = done >= 100 ? t('Saving…') : `${t('Uploading photo')}${which}: ${done}%`
  return (
    <div data-upload="" className="mb-3 flex items-center gap-3 rounded-lg border border-border bg-white/60 px-3 py-2">
      <img src={upload.preview} alt="" className="size-12 flex-none rounded-md bg-muted object-cover" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs text-ink-soft tabular-nums">{words}</p>
        <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={done} aria-label={t('Uploading photo')} className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-ink transition-[width] duration-200" style={{ width: `${done}%` }} />
        </div>
      </div>
      <Button variant="ghost" size="sm" onClick={upload.cancel}>{t('Cancel')}</Button>
    </div>
  )
}
