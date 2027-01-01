'use client'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ImagePlus } from 'lucide-react'
import { uploadPhotos, PhotoSelectionError } from '@/lib/photos/selection'
import { IconButton } from '@/components/ui/icon-button'
import { SearchField } from '@/components/ui/search-field'
import { cn } from '@/lib/utils'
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
  const { t, canEdit, openPhoto, notify } = useApp()
  const queryClient = useQueryClient()
  const asked = useQuery({ queryKey: qk.mediaOf(person.id), queryFn: () => api<Media[]>(`persons/${person.id}/media`) })
  const photos = asked.data ?? NONE
  const input = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  // Originals without a preview may contain camera metadata. Keep them out of reader galleries.
  const showFiles = canEdit && !activeApiTransport()
  const items = useMemo(() => photos.filter((m) => m.kind === 'image' || (showFiles && m.kind === 'file' && (m.mime.startsWith('image/') || /\.hei[cf]$/i.test(m.originalName)))), [photos, showFiles])
  useEffect(() => watchUploads(person.id), [person.id])
  const all = useSyncExternalStore(subscribeUploads, uploads, uploads)
  const sending = all.filter((u) => u.personId === person.id)
  const upload = useWrite(async ({ files: selected, stop }: { files: File[]; stop: AbortController }) => {
    return uploadPhotos(selected, stop.signal, async (file, index, count) => {
      const form = new FormData()
      form.set('file', file)
      form.set('personId', person.id)
      if (activeApiTransport()) return api<Media>('media', { body: form })
      const preview = URL.createObjectURL(file)
      const row = startUpload({ personId: person.id, index, count, total: file.size, preview, cancel: () => stop.abort() })
      try { return await api<Media>('media', { body: form, signal: stop.signal, onProgress: row.progress }) }
      finally { row.end(); URL.revokeObjectURL(preview) }
    })
  }, [['media', person.id]], (error) => {
    // Cancelled by the person: what had gone before stays, and there is nothing to tell them.
    if (error?.name === 'AbortError') { void queryClient.invalidateQueries({ queryKey: ['media', person.id] }); return }
    if (error instanceof PhotoSelectionError) {
      notify(t('Choose photos or a valid ZIP. Limit: 500 photos, 40 MB each, 128 MB per ZIP batch.'), [], true)
      return
    }
    void queryClient.invalidateQueries({ queryKey: qk.mediaOf(person.id) })
    if (error && (error as Error & { status?: number }).status === 503) {
      void queryClient.invalidateQueries({ queryKey: ['graph'] })
      void queryClient.invalidateQueries({ queryKey: ['history'] })
      notify(t('A photo may have been saved, but confirmation failed. Check the gallery before trying again.'), [], true)
    } else notify(t('That did not work. Check the connection and try again.'), [], true)
  }, { upload: true })
  const choose = async (files: File[]) => {
    if (!canEdit || upload.isPending || !files.length) return
    const result = await upload.mutateAsync({ files, stop: new AbortController() }).catch(() => null)
    if (!result) return
    const { added, files: originals, rejected } = result
    // A different card or an unsaved caption may be open by the time the upload finishes.
    const message = t('Saved: {saved}. No preview: {files}. Rejected: {rejected}.')
      .replace('{saved}', String(added.length + originals)).replace('{files}', String(originals)).replace('{rejected}', String(rejected))
    notify(message, added.length ? [{ label: t('Open'), run: () => openPhoto(added[0], added) }] : [],
      { variant: rejected ? 'warning' : 'success' })
  }
  const empty = !items.length && !unanswered(asked)
  return (
    <div className="px-4 py-4">
      {canEdit && (
        <>
          <Button variant="bare" data-photo-drop="" aria-label={t('Upload photo')} aria-disabled={upload.isPending} aria-busy={upload.isPending}
            className={cn('mb-3 flex w-full items-center justify-center gap-3 rounded-xl border border-dashed px-3 transition-colors hover:border-rust hover:bg-muted',
              empty ? 'flex-col py-9' : 'py-3', dragging ? 'border-rust bg-muted' : 'border-ink-faint/60 bg-muted/30')}
            onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = upload.isPending ? 'none' : 'copy'; setDragging(!upload.isPending) }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false) }}
            onDrop={(e) => { e.preventDefault(); setDragging(false); void choose([...e.dataTransfer.files]) }}
            onClick={() => { if (!upload.isPending) input.current?.click() }}>
            <ImagePlus size={empty ? 32 : 22} strokeWidth={1.6} className="shrink-0 text-rust" aria-hidden />
            <span className={cn('flex flex-col gap-0.5', !empty && 'text-left')}>
              <span className="text-sm font-medium text-ink">{upload.isPending ? t('Uploading files') : t('Upload photo')}</span>
              <span className="text-xs text-ink-soft">{t('Drop photos or a ZIP here, or click to choose files')}</span>
            </span>
          </Button>
          {sending.map((u) => <UploadRow key={u.id} upload={u} />)}
          {upload.isPaused && !sending.length && (
            <p role="status" className="mb-3 flex items-center gap-2 text-xs text-ink-soft">
              <span className="min-w-0 flex-1">{t('The photo will be sent when the connection returns. Keep this page open.')}</span>
              <Button variant="ghost" size="sm" onClick={() => { upload.variables?.stop.abort(); upload.reset() }}>{t('Cancel')}</Button>
            </p>
          )}
          <FileInput ref={input} aria-label={t('Upload files')} accept={activeApiTransport() ? 'image/jpeg,image/png,image/webp,.zip' : 'image/*,.zip'} multiple onChange={(e) => {
            const files = [...(e.target.files ?? [])]
            e.target.value = ''
            void choose(files)
          }} />
        </>
      )}
      {unanswered(asked) ? <NoAnswer query={asked} shape="tiles" /> : empty && !canEdit ? <p className="text-ink-faint text-sm">{t('No photos yet')}</p> :
        <Gallery key={person.id} photos={items} openPhoto={openPhoto} />}
    </div>
  )
}

const PAGE = 36

function Gallery({ photos, openPhoto }: { photos: Media[]; openPhoto: (id: string, list: string[]) => void }) {
  const { t } = useApp()
  const [search, setSearch] = useState('')
  const [current, setCurrent] = useState(0)
  const term = search.toLowerCase().trim()
  const matches = useMemo(() => term ? photos.filter((m) => [m.originalName, m.caption, m.date, m.place].some((text) => text.toLowerCase().includes(term))) : photos, [photos, term])
  const last = Math.max(0, Math.ceil(matches.length / PAGE) - 1)
  const page = Math.min(last, current)
  const grid = useRef<HTMLDivElement>(null)
  const changePage = (value: number) => {
    setCurrent(value)
    grid.current?.closest('[role="tabpanel"]')?.scrollTo({ top: 0 })
  }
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
  }, [photos, page, search])
  return (
    <>
      {(photos.length > 12 || search) && (
        <div className="sticky top-0 z-10 mb-2 flex flex-wrap items-center gap-1 bg-background py-1">
          <SearchField className="min-w-32 flex-1" value={search} onValueChange={(v) => { setSearch(v); changePage(0) }} aria-label={t('Search')} placeholder={t('Caption, year, place or file name')} />
          {last > 0 && <div className="flex items-center gap-1">
            <IconButton action="previous" size="sm" aria-label={t('Previous page')} disabled={page === 0} onClick={() => changePage(page - 1)} />
            <span className="text-xs tabular-nums text-ink-soft" aria-live="polite">{page + 1} / {last + 1}</span>
            <IconButton action="next" size="sm" aria-label={t('Next page')} disabled={page === last} onClick={() => changePage(page + 1)} />
          </div>}
        </div>
      )}
      {search && !matches.length && <p className="text-sm text-ink-soft">{t('Nothing found.')}</p>}
      <div ref={grid} className="grid grid-cols-3 items-start gap-2 [grid-template-columns:repeat(auto-fill,minmax(min(100%,94px),1fr))]">
        {matches.slice(page * PAGE, (page + 1) * PAGE).map((m, index) => {
          if (m.kind === 'file') return <Original key={m.id} file={m} />
          const label = m.caption || m.originalName || `${t('photo')} ${page * PAGE + index + 1}`
          return <Button variant="bare" key={m.id}
            aria-label={label}
            title={m.caption ? undefined : label}
            className="min-w-0 text-left hover:opacity-90 transition" onClick={() => openPhoto(m.id, matches.filter((i) => i.kind === 'image').map((i) => i.id))}>
            <img data-id={m.id} data-thumb={`/api/v1/media/${m.id}/file?size=thumb`} alt={label} className="picture-wait tile aspect-square w-full rounded-md bg-muted object-cover" loading="lazy" decoding="async" />
            {m.caption && <span className="mt-0.5 block text-xs text-ink-soft line-clamp-2 break-words" title={m.caption}>{m.caption}</span>}
          </Button>
        })}
      </div>
    </>
  )
}

function Original({ file }: { file: Media }) {
  const { t, confirm } = useApp()
  const del = useWrite(() => api(`media/${file.id}`, { method: 'DELETE' }), [['photo', file.id], ['media'], ['pages']])
  const remove = async () => {
    if (await confirm(t('Delete this photo? You can undo it in History.'), t('Delete'), file.originalName)) del.mutate()
  }
  return (
    <div className="grid min-w-0 gap-1 rounded-md bg-muted p-2 text-xs">
      <span className="break-all">{file.originalName}</span>
      <span className="text-ink-soft">{t('Preview unavailable')}</span>
      <div className="flex flex-wrap items-center justify-between">
        <Button asChild variant="link" size="xs"><a href={mediaUrl(file.id, 'orig')} download>{t('Download')}</a></Button>
        <IconButton action="delete" size="xs" tone="danger" aria-label={t('Delete')} disabled={del.isPending} onClick={remove} />
      </div>
    </div>
  )
}
