'use client'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Crop, RotateCw } from 'lucide-react'
import type { Area } from 'react-easy-crop'
import 'react-easy-crop/react-easy-crop.css'
import { mediaUrl, useT } from '@/lib/client'
import { originalPhoto, photoCopy } from '@/lib/photos/copy'
import { saveBlob } from '@/lib/util/download'
import type { Media } from '@/lib/types'
import { ActionButton } from '../ui/action-button'
import { Button } from '../ui/button'
import { Range } from '../ui/file-input'
import { IconButton } from '../ui/icon-button'
import { Loader } from '../ui/loader'
import { Notice } from '../ui/notice'

const Cropper = lazy(() => import('react-easy-crop'))

type CopyProps = {
  photo: Media
  start: 0 | 1 | null
  onStart: (turns: 0 | 1 | null) => void
  disabled: boolean
  cancelRef: React.Ref<HTMLButtonElement>
}

export function PhotoCopyTools({ photo, start, onStart, disabled, cancelRef }: CopyProps) {
  const t = useT()
  const [attempt, setAttempt] = useState(0)
  const crop = useRef<HTMLButtonElement>(null)
  const rotate = useRef<HTMLButtonElement>(null)
  const cancel = () => {
    onStart(null)
    const trigger = start ? rotate : crop
    requestAnimationFrame(() => trigger.current?.focus())
  }
  return (
    <div data-photo-copy={start === null ? undefined : ''} role="group" aria-label={t('Crop and rotate')} className="min-h-0 w-full max-h-[min(60dvh,calc(var(--app-h)-92px))] overflow-auto md:max-h-full [@media(max-height:500px)_and_(min-width:520px)]:max-h-full">
      {start === null ? (
        <div className="flex justify-center gap-2">
          <IconButton ref={crop} icon={Crop} size="lg" className="text-white hover:bg-white/15 hover:text-white" aria-label={t('Crop photo')} disabled={disabled} onClick={() => onStart(0)} />
          <IconButton ref={rotate} icon={RotateCw} size="lg" className="text-white hover:bg-white/15 hover:text-white" aria-label={t('Rotate 90°')} disabled={disabled} onClick={() => onStart(1)} />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2 bg-background p-2">
          <CopyEditor key={attempt} photo={photo} initialTurns={start} retry={() => setAttempt((n) => n + 1)}>
            <Button ref={cancelRef} variant="secondary" autoFocus onClick={cancel}>{t('Cancel')}</Button>
          </CopyEditor>
        </div>
      )}
    </div>
  )
}

function CopyEditor({ photo, initialTurns, retry, children }: { photo: Media; initialTurns: number; retry: () => void; children: React.ReactNode }) {
  const t = useT()
  const [src, setSrc] = useState('')
  const [error, setError] = useState(false)
  const [turns, setTurns] = useState(initialTurns)
  const [crop, setCrop] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [area, setArea] = useState<Area | null>(null)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const [ratio, setRatio] = useState(photo.width && photo.height ? photo.width / photo.height : 1)
  const image = useRef<React.RefObject<HTMLImageElement> | null>(null)
  const active = useRef(false)
  const preview = mediaUrl(photo.id)
  useEffect(() => {
    const stop = new AbortController()
    let url = ''
    active.current = true
    void originalPhoto(mediaUrl(photo.id, 'orig'), stop.signal).then((blob) => {
      if (stop.signal.aborted) return
      if (blob) url = URL.createObjectURL(blob)
      setSrc(url || preview)
    }).catch(() => { if (!stop.signal.aborted) setError(true) })
    return () => {
      active.current = false
      stop.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [photo.id, preview])

  const download = async () => {
    const node = image.current?.current
    if (!area || !node || saving) return
    setSaving(true)
    setFailed(false)
    try {
      const blob = await photoCopy(node, turns, area)
      const stem = photo.originalName.replace(/\.[^.]+$/, '').replace(/[/\\]/g, '_') || 'photo'
      if (active.current) saveBlob(blob, stem + '-copy.png')
    } catch { setFailed(true) }
    finally { setSaving(false) }
  }
  const reset = () => {
    setZoom(1)
    setCrop({ x: 0, y: 0 })
    setTurns(0)
    setFailed(false)
  }
  if (error) return (
    <>
      <Notice>{t('This did not load. Check the connection.')}</Notice>
      <ActionButton variant="secondary" action="retry" onClick={retry}>{t('Try again')}</ActionButton>
      {children}
    </>
  )
  const loading = <Loader label={t('Loading…')} />
  return (
    <>
      <p className="text-xs text-ink-soft">{t('Move and zoom the photo to crop it. The original stays unchanged.')}</p>
      {src === preview && <Notice tone="info">{t('The original is too large or in an unsupported format. This copy uses the preview.')}</Notice>}
      <div className="relative mx-auto grid aspect-square w-full max-w-[max(130px,calc(var(--photo-h)-180px))] max-md:max-w-[max(130px,calc(var(--app-h)*.6-208px))] place-items-center overflow-hidden rounded-lg bg-ink">
        {src ? <Suspense fallback={loading}>
          <Cropper image={src} cropperProps={{ 'aria-label': t('Crop photo') }} crop={crop} zoom={zoom} maxZoom={5} rotation={turns * 90} aspect={turns % 2 ? 1 / ratio : ratio}
            setImageRef={(ref) => { image.current = ref }} onMediaLoaded={(m) => setRatio(m.naturalWidth / m.naturalHeight)}
            mediaProps={{ alt: photo.caption || t('photo'), onError: () => { if (src === preview) setError(true); else setSrc(preview) } }}
            onCropChange={setCrop} onZoomChange={setZoom} onCropAreaChange={(_, pixels) => setArea(pixels)} />
        </Suspense> : loading}
      </div>
      <div className="flex items-center gap-1">
        <IconButton action="zoomOut" disabled={zoom <= 1} onClick={() => setZoom(Math.max(1, zoom - 0.25))} />
        <Range aria-label={t('Zoom in')} min={1} max={5} step={0.01} value={zoom} className="min-w-0 flex-1" onChange={(e) => setZoom(+e.target.value)} />
        <IconButton action="zoomIn" disabled={zoom >= 5} onClick={() => setZoom(Math.min(5, zoom + 0.25))} />
        <IconButton icon={RotateCw} aria-label={t('Rotate 90°')} onClick={() => {
          setTurns((turns + 1) % 4)
          setCrop({ x: -crop.y, y: crop.x })
        }} />
        <IconButton action="restore" aria-label={t('Reset')} onClick={reset} />
      </div>
      {failed && <Notice>{t('Could not make the copy, so nothing was changed. Try again.')}</Notice>}
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <span className="text-xs text-ink-soft tabular-nums max-md:w-full max-md:text-center">{area && `${area.width} × ${area.height} PNG`}</span>
        {children}
        <ActionButton action="download" variant="primary" disabled={!area || !area.width || !area.height} loading={saving} onClick={download}>{t('Download copy')}</ActionButton>
      </div>
    </>
  )
}
