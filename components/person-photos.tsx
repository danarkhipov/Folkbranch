'use client'
import { FileInput } from '@/components/ui/file-input'
import { useEffect, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api, mediaUrl, useApp, useWrite } from '@/lib/client'
import { type Media, type Person } from '@/lib/types'
import { Button } from '@/components/ui/button'
import { qk } from '@/lib/query-keys'

export function PhotosTab({ person }: { person: Person }) {
  const { t, canEdit, openPhoto } = useApp()
  const { data: photos = [] } = useQuery({ queryKey: qk.mediaOf(person.id), queryFn: () => api<Media[]>(`persons/${person.id}/media`) })
  const input = useRef<HTMLInputElement>(null)
  const grid = useRef<HTMLDivElement>(null)
  // Browser lazy loading alone can fetch most of a long album inside a small scrolling panel.
  useEffect(() => {
    if (!grid.current) return
    const pending = grid.current.querySelectorAll<HTMLImageElement>('img[data-thumb]:not([src])')
    if (!pending.length) return
    const show = (img: HTMLImageElement) => { img.src = img.dataset.thumb! }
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
          <Button variant="dashed" className="mb-3" disabled={upload.isPending} aria-busy={upload.isPending} onClick={() => input.current?.click()}>{t('Upload photo')}</Button>
          <FileInput ref={input} accept="image/*" multiple onChange={async (e) => {
            const last = await upload.mutateAsync([...(e.target.files ?? [])])
            e.target.value = ''
            if (last) openPhoto(last.id)
          }} />
        </>
      )}
      {!images.length && <p className="text-ink-faint text-sm">{t('Add the first photo: pictures help you recognise a person')}</p>}
      <div ref={grid} className="grid grid-cols-3 gap-2">
        {images.map((m) => (
          <Button variant="bare" key={m.id} className="min-w-0 text-left hover:opacity-90 transition" onClick={() => openPhoto(m.id, images.map((i) => i.id))}>
            <img data-thumb={mediaUrl(m.id, 'thumb')} alt={m.caption || m.originalName} className="aspect-square w-full rounded-md bg-muted object-cover" loading="lazy" decoding="async" />
            {m.caption && <span className="mt-0.5 block text-xs text-ink-soft line-clamp-2 break-anywhere" title={m.caption}>{m.caption}</span>}
          </Button>
        ))}
      </div>
    </div>
  )
}
