'use client'
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { FileInput } from '@/components/ui/file-input'
import { api, mediaUrl, useApp, useWrite } from '@/lib/client'
import { activeApiTransport } from '@/lib/api-transport'
import { resolveDemoFileUrl } from '@/lib/browser-demo/media-url'
import { type Media, type Person } from '@/lib/types'
import { Button } from '@/components/ui/button'
import { qk } from '@/lib/query-keys'
import { loadViewer } from './load-viewer'
import { startUpload, subscribeUploads, uploads, watchUploads } from '@/lib/upload'
import { UploadRow } from './upload-row'
import { NoAnswer, unanswered } from '@/components/ui/no-answer'

const NONE: Media[] = []

export function PhotosTab({ person }: { person: Person }) {
  const { t, canEdit: canWrite, openPhoto, notify } = useApp()
  const queryClient = useQueryClient()
  const canEdit = canWrite
  const asked = useQuery({ queryKey: qk.mediaOf(person.id), queryFn: () => api<Media[]>(`persons/${person.id}/media`) })
  const photos = asked.data ?? NONE
  const input = useRef<HTMLInputElement>(null)
  const grid = useRef<HTMLDivElement>(null)
  // A gallery on screen means the viewer is one press away: its file comes now, not after the press.
  useEffect(() => { loadViewer().catch(() => {}) }, [])
  // Browser lazy loading alone can fetch most of a long album inside a small scrolling panel.
  useEffect(() => {
    if (!grid.current) return
    const pending = grid.current.querySelectorAll<HTMLImageElement>('img[data-thumb]:not([src])')
    if (!pending.length) return
    const show = (img: HTMLImageElement) => {
      const src = img.dataset.thumb!
      if (!activeApiTransport()) { img.src = src; return }
      void resolveDemoFileUrl(src).then((url) => {
        if (img.isConnected && img.dataset.thumb === src) img.src = url || mediaUrl(img.dataset.id!, 'thumb')
      }).catch(() => { if (img.isConnected) img.src = mediaUrl(img.dataset.id!, 'thumb') })
    }
    if (typeof IntersectionObserver === 'undefined') { pending.forEach(show); return }
    const observer = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) if (isIntersecting) {
        observer.unobserve(target)
        show(target as HTMLImageElement)
      }
    }, { root: grid.current.closest('[role="tabpanel"]'), rootMargin: '200px 0px' })
    pending.forEach((img) => observer.observe(img))
    return () => observer.disconnect()
  }, [photos])
  useEffect(() => watchUploads(person.id), [person.id])
  const all = useSyncExternalStore(subscribeUploads, uploads, uploads)
  const sending = all.filter((u) => u.personId === person.id)
  const upload = useWrite(async ({ files, stop }: { files: File[]; stop: AbortController }) => {
    const demo = !!activeApiTransport()
    let last: Media | null = null
    let firstFailure: unknown
    let failed = 0
    for (const [index, f] of files.entries()) {
      const form = new FormData()
      form.set('file', f)
      form.set('personId', person.id)
      if (!demo) {
        if (stop.signal.aborted) break
        const preview = URL.createObjectURL(f)
        const row = startUpload({ personId: person.id, index: index + 1, count: files.length, total: f.size, preview, cancel: () => stop.abort() })
        try { last = await api<Media>('media', { body: form, signal: stop.signal, onProgress: row.progress }) }
        finally { row.end(); URL.revokeObjectURL(preview) }
        continue
      }
      try { last = await api<Media>('media', { body: form }) }
      catch (error) {
        if ((error as Error & { status?: number }).status === 503) throw error
        firstFailure ??= error
        failed++
      }
    }
    if (failed && !last) throw firstFailure
    // Cancelled between two files: nothing opens by itself.
    return { last: stop.signal.aborted ? null : last, partial: failed > 0 }
  }, [['media', person.id]], (error) => {
    // Cancelled by the person: what had gone before stays, and there is nothing to tell them.
    if (error?.name === 'AbortError') { void queryClient.invalidateQueries({ queryKey: ['media', person.id] }); return }
    if (error && (error as Error & { status?: number }).status === 503) {
      void queryClient.invalidateQueries({ queryKey: ['graph'] })
      void queryClient.invalidateQueries({ queryKey: ['history'] })
      void queryClient.invalidateQueries({ queryKey: ['media', person.id] })
      notify(t('A photo may have been saved, but confirmation failed. Check the gallery before trying again.'), [], true)
    } else notify(t('That did not work. Check the connection and try again.'), [], true)
  }, { upload: true })
  const images = photos.filter((m) => m.kind === 'image')
  return (
    <div className="px-4 py-4">
      {canEdit && (
        <>
          <Button variant="dashed" className="mb-3" disabled={upload.isPending} aria-busy={upload.isPending} onClick={() => input.current?.click()}>{t('Upload photo')}</Button>
          {sending.map((u) => <UploadRow key={u.id} upload={u} />)}
          {upload.isPaused && !sending.length && (
            <p role="status" className="mb-3 flex items-center gap-2 text-xs text-ink-soft">
              <span className="min-w-0 flex-1">{t('The photo will be sent when the connection returns. Keep this page open.')}</span>
              <Button variant="ghost" size="sm" onClick={() => { upload.variables?.stop.abort(); upload.reset() }}>{t('Cancel')}</Button>
            </p>
          )}
          <FileInput ref={input} accept={activeApiTransport() ? 'image/jpeg,image/png,image/webp' : 'image/*'} multiple onChange={async (e) => {
            let result: { last: Media | null; partial: boolean } | undefined
            try { result = await upload.mutateAsync({ files: [...(e.target.files ?? [])], stop: new AbortController() }) }
            catch { return }
            finally { e.target.value = '' }
            if (result.partial) notify(t('Some photos were saved, but one or more selected files could not be uploaded.'), [], true)
            else if (result.last) openPhoto(result.last.id)
          }} />
        </>
      )}
      {unanswered(asked) ? <NoAnswer query={asked} shape="tiles" /> : !images.length && <p className="text-ink-faint text-sm">{t('Add the first photo: pictures help you recognise a person')}</p>}
      <div ref={grid} className="grid grid-cols-3 gap-2">
        {images.map((m, index) => {
          const label = m.caption || m.originalName || `${t('photo')} ${index + 1}`
          return <Button variant="bare" key={m.id}
            aria-label={label}
            title={m.caption ? undefined : label}
            className="min-w-0 text-left hover:opacity-90 transition" onClick={() => openPhoto(m.id, images.map((i) => i.id))}>
            <img data-id={m.id} data-thumb={`/api/v1/media/${m.id}/file?size=thumb`} alt={label} className="picture-wait tile aspect-square w-full rounded-md bg-muted object-cover" loading="lazy" decoding="async" />
            {m.caption && <span className="mt-0.5 block text-xs text-ink-soft line-clamp-2 break-words hyphens-auto" title={m.caption}>{m.caption}</span>}
          </Button>
        })}
      </div>
    </div>
  )
}
