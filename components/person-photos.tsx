'use client'
import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { FileInput } from '@/components/ui/file-input'
import { api, mediaUrl, useApp, useWrite } from '@/lib/client'
import { activeApiTransport } from '@/lib/api-transport'
import { resolveDemoFileUrl } from '@/lib/browser-demo/media-url'
import { type Media, type Person } from '@/lib/types'
import { Button } from '@/components/ui/button'
import { qk } from '@/lib/query-keys'

function PhotoThumbnail({ media }: { media: Media }) {
  const demo = activeApiTransport()
  const [localUrl, setLocalUrl] = useState('')
  useEffect(() => {
    if (!demo) return
    let current = true
    void resolveDemoFileUrl(`/api/v1/media/${media.id}/file?size=thumb`).then((url) => {
      if (current && url) setLocalUrl(url)
    }).catch(() => { if (current) setLocalUrl('') })
    return () => { current = false }
  }, [demo, media.id])
  return <img src={demo && localUrl ? localUrl : mediaUrl(media.id, 'thumb')} alt={media.caption || media.originalName} className="aspect-square w-full rounded-md bg-muted object-cover" loading="lazy" />
}

export function PhotosTab({ person }: { person: Person }) {
  const { t, canEdit: canWrite, openPhoto, notify } = useApp()
  const queryClient = useQueryClient()
  const canEdit = canWrite
  const { data: photos = [] } = useQuery({ queryKey: qk.mediaOf(person.id), queryFn: () => api<Media[]>(`persons/${person.id}/media`) })
  const input = useRef<HTMLInputElement>(null)
  const upload = useWrite(async (files: File[]) => {
    const demo = !!activeApiTransport()
    let last: Media | null = null
    let firstFailure: unknown
    let failed = 0
    for (const f of files) {
      const form = new FormData()
      form.set('file', f)
      form.set('personId', person.id)
      if (!demo) {
        last = await api<Media>('media', { body: form })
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
    return { last, partial: failed > 0 }
  }, [['media', person.id]], (error) => {
    if (error && (error as Error & { status?: number }).status === 503) {
      void queryClient.invalidateQueries({ queryKey: ['graph'] })
      void queryClient.invalidateQueries({ queryKey: ['history'] })
      void queryClient.invalidateQueries({ queryKey: ['media', person.id] })
      notify(t('A photo may have been saved, but confirmation failed. Check the gallery before trying again.'), [], true)
    } else notify(t('That did not work. Check the connection and try again.'), [], true)
  })
  const images = photos.filter((m) => m.kind === 'image')
  return (
    <div className="px-4 py-4">
      {canEdit && (
        <>
          <Button variant="dashed" className="mb-3" disabled={upload.isPending} aria-busy={upload.isPending} onClick={() => input.current?.click()}>{t('Upload photo')}</Button>
          <FileInput ref={input} accept={activeApiTransport() ? 'image/jpeg,image/png,image/webp' : 'image/*'} multiple onChange={async (e) => {
            let result: { last: Media | null; partial: boolean } | undefined
            try { result = await upload.mutateAsync([...(e.target.files ?? [])]) }
            catch { return }
            finally { e.target.value = '' }
            if (result.partial) notify(t('Some photos were saved, but one or more selected files could not be uploaded.'), [], true)
            else if (result.last) openPhoto(result.last.id)
          }} />
        </>
      )}
      {!images.length && <p className="text-ink-faint text-sm">{t('Add the first photo: pictures help you recognise a person')}</p>}
      <div className="grid grid-cols-3 gap-2">
        {images.map((m) => (
          <Button variant="bare" key={m.id} className="min-w-0 text-left hover:opacity-90 transition" onClick={() => openPhoto(m.id, images.map((i) => i.id))}>
            <PhotoThumbnail media={m} />
            {m.caption && <span className="mt-0.5 block text-xs text-ink-soft line-clamp-2 break-anywhere" title={m.caption}>{m.caption}</span>}
          </Button>
        ))}
      </div>
    </div>
  )
}
