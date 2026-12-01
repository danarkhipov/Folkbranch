'use client'
import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api, mediaUrl, useApp, useWrite } from '@/lib/client'
import { activeApiTransport } from '@/lib/api-transport'
import { resolveDemoFileUrl } from '@/lib/browser-demo/media-url'
import { type Media, type Person } from '@/lib/types'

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
  return <img src={demo && localUrl ? localUrl : mediaUrl(media.id, 'thumb')} alt={media.caption} className="aspect-square w-full rounded-md bg-muted object-cover" loading="lazy" />
}

export function PhotosTab({ person }: { person: Person }) {
  const { t, canEdit: canWrite, openPhoto } = useApp()
  const canEdit = canWrite && !activeApiTransport()
  const { data: photos = [] } = useQuery({ queryKey: ['media', person.id], queryFn: () => api<Media[]>(`persons/${person.id}/media`) })
  const input = useRef<HTMLInputElement>(null)
  const upload = useWrite(async (files: File[]) => {
    let last: Media | null = null
    for (const f of files) {
      const form = new FormData()
      form.set('file', f)
      form.set('personId', person.id)
      last = await api<Media>('media', { body: form })
    }
    return last
  }, [['media', person.id]])
  const images = photos.filter((m) => m.kind === 'image')
  return (
    <div className="px-4 py-4">
      {canEdit && (
        <>
          <button className="add-btn mb-3" disabled={upload.isPending} aria-busy={upload.isPending} onClick={() => input.current?.click()}>{t('Upload photo')}</button>
          <input ref={input} type="file" accept="image/*" multiple hidden onChange={async (e) => {
            const last = await upload.mutateAsync([...(e.target.files ?? [])])
            e.target.value = ''
            if (last) openPhoto(last.id)
          }} />
        </>
      )}
      {!images.length && <p className="text-ink-faint text-sm">{t('Add the first photo: pictures help you recognise a person')}</p>}
      <div className="grid grid-cols-3 gap-2">
        {images.map((m) => (
          <button key={m.id} className="min-w-0 text-left hover:opacity-90 transition" onClick={() => openPhoto(m.id, images.map((i) => i.id))}>
            <PhotoThumbnail media={m} />
            {m.caption && <span className="mt-0.5 block text-xs text-ink-soft line-clamp-2 break-anywhere" title={m.caption}>{m.caption}</span>}
          </button>
        ))}
      </div>
    </div>
  )
}
