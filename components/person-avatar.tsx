'use client'
import { FileInput, Range } from '@/components/ui/file-input'
import { useEffect, useRef, useState, type ComponentType } from 'react'
import type { CropperProps } from 'react-easy-crop'
import { lazyPart } from './lazy'
import 'react-easy-crop/react-easy-crop.css'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { api, useApp, useWrite } from '@/lib/client'
import { Portrait } from './portrait'
import { type Media, type Person } from '@/lib/types'
import { Button } from '@/components/ui/button'

// The library's own props are all optional to a caller: it fills in the rest itself.
const Cropper = lazyPart(async () => (await import('react-easy-crop')).default as unknown as ComponentType<Partial<CropperProps>>, { frame: 'fill', rank: 12, name: 'photo' })

export function AvatarButton({ person }: { person: Person }) {
  const { canEdit, t } = useApp()
  const input = useRef<HTMLInputElement>(null)
  const [src, setSrc] = useState<File | null>(null)
  const [srcUrl, setSrcUrl] = useState('')
  useEffect(() => () => { if (srcUrl) URL.revokeObjectURL(srcUrl) }, [srcUrl])
  const [crop, setCrop] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [area, setArea] = useState<import('react-easy-crop').Area | null>(null)
  const close = () => { setSrc(null); setSrcUrl(''); setArea(null) }

  const save = useWrite(async () => {
    const form = new FormData()
    form.set('file', src!)
    form.set('personId', person.id)
    const m = await api<Media>('media', { body: form })
    const a = area!
    await api(`persons/${person.id}/avatar`, { method: 'PUT', json: { mediaId: m.id, crop: { x: a.x / 100, y: a.y / 100, w: a.width / 100, h: a.height / 100 } } })
  }, [['media', person.id]])

  return (
    <>
      <Button variant="bare" disabled={!canEdit} aria-label={t('Choose photo')} title={canEdit ? t('Choose photo') : undefined} className="w-[48px] h-[48px] flex-none rounded-full overflow-hidden bg-[#e7dfcd] flex-none shadow-[0_0_0_3px_#fffdf8,0_2px_10px_rgb(60_45_20/.25)] enabled:hover:opacity-85 transition" onClick={() => input.current?.click()}>
        <Portrait person={person} lazy={false} />
      </Button>
      <FileInput ref={input} accept="image/*" onChange={(e) => {
        const f = e.target.files?.[0]
        if (f) { setSrc(f); setSrcUrl(URL.createObjectURL(f)); setZoom(1); setCrop({ x: 0, y: 0 }) }
        e.target.value = ''
      }} />
      <Dialog open={!!src} onOpenChange={(o) => { if (!o) close() }}>
        <DialogContent className="max-w-md">
          <DialogTitle className="font-serif font-medium">{t('Crop avatar')}</DialogTitle>
          <div className="relative h-80 rounded-lg overflow-hidden bg-ink">
            <Cropper image={srcUrl} crop={crop} zoom={zoom} aspect={1} cropShape="round" showGrid={false} onCropChange={setCrop} onZoomChange={setZoom} onCropComplete={setArea} />
          </div>
          <Range min={1} max={4} step={0.01} value={zoom} onChange={(e) => setZoom(+e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={close}>{t('Cancel')}</Button>
            <Button variant="primary" disabled={!area || save.isPending} aria-busy={save.isPending} onClick={async () => { await save.mutateAsync(); close() }}>{t('Save')}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
