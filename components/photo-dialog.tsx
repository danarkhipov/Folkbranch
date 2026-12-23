'use client'
import { CloseButton, DialogControl, IconButton } from '@/components/ui/icon-button'
import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { ScanFace, UserRound } from 'lucide-react'
import Lightbox from 'yet-another-react-lightbox'
import Zoom from 'yet-another-react-lightbox/plugins/zoom'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { api, mediaUrl, useApp, useWrite } from '@/lib/client'
import { activeApiTransport } from '@/lib/api-transport'
import { resolveDemoFileUrl } from '@/lib/browser-demo/media-url'
import { overlap, squareCrop } from '@/lib/faces'
import { useModel } from '@/lib/smart/models'
import { useSmart } from '@/lib/smart/settings'
import { ModelPrompt } from './model-prompt'
import type { FaceProgress, Guess } from '@/lib/smart/face-id'
import { cn } from '@/lib/utils'
import { personName, type Box, type Media } from '@/lib/types'
import { Mini, PersonPopover } from './person-pickers'
import { DateField } from './person-fields'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { ActionButton } from '@/components/ui/action-button'
import { qk } from '@/lib/query-keys'
import { importRetry } from '@/lib/import-retry'
import { NoAnswer } from '@/components/ui/no-answer'
import { Loader } from '@/components/ui/loader'

export function PhotoDialog({ state, onClose }: { state: { id: string; list?: string[] } | null; onClose: () => void }) {
  const [index, setIndex] = useState(0)
  useEffect(() => setIndex(state?.list ? Math.max(0, state.list.indexOf(state.id)) : 0), [state])
  const id = state?.list ? state.list[index] ?? state.id : state?.id
  return (
    <Dialog open={!!state} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-[min(1120px,calc(var(--app-w)-32px))] sm:max-w-[min(1120px,calc(var(--app-w)-32px))] p-0 overflow-hidden gap-0" showCloseButton={false}>
        {id && <Photo key={id} id={id} list={state?.list} index={index} setIndex={setIndex} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  )
}

function Photo({ id, list, index, setIndex, onClose }: { id: string; list?: string[]; index: number; setIndex: (i: number) => void; onClose: () => void }) {
  const { t, canEdit: canWrite, byId, focus, confirm } = useApp()
  const demo = !!activeApiTransport()
  const canEdit = canWrite && !demo
  const qc = useQueryClient()
  // The gallery's list already says how big the photo is, and what is written under it: the frame is drawn at its final size
  // at once, and the photo's own answer only brings it up to date.
  const asked = useQuery({ queryKey: qk.photo(id), queryFn: () => api<Media>(`media/${id}`), placeholderData: () => listed(qc, id) })
  const m = asked.data
  /** The picture itself: on its way, on the screen, or lost (with a retry; each try is a new element). */
  const [shot, setShot] = useState<'loading' | 'here' | 'lost'>('loading')
  const [attempt, setAttempt] = useState(0)
  const again = () => { setShot('loading'); setAttempt((n) => n + 1) }
  useEffect(() => {
    if (shot !== 'lost') return
    addEventListener('online', again)
    return () => removeEventListener('online', again)
  }, [shot])
  const [localImage, setLocalImage] = useState('')
  useEffect(() => {
    if (!demo || !m) return
    let current = true
    void resolveDemoFileUrl(`/api/v1/media/${id}/file?size=medium`).then((url) => {
      if (current && url) setLocalImage(url)
    }).catch(() => { if (current) setLocalImage('') })
    return () => { current = false }
  }, [demo, id, m?.id])
  const imageSource = demo && localImage ? localImage : mediaUrl(id)
  const refresh = [['photo', id], ['media']]
  const img = useRef<HTMLImageElement>(null)
  const [draft, setDraft] = useState<Box | null>(null)
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null)
  const [pick, setPick] = useState<Box | null>(null)
  const [faces, setFaces] = useState<Box[]>([])
  const [scan, setScan] = useState<'' | 'busy' | 'none' | 'error'>('')
  const [findOn] = useSmart('faces')
  const [recognizeOn] = useSmart('recognize')
  const findModel = useModel('faces')
  const recognizeModel = useModel('recognize')
  const [guesses, setGuesses] = useState<(Guess | null)[]>([])
  const [learning, setLearning] = useState<FaceProgress | null>(null)
  const [learnFailed, setLearnFailed] = useState(false)
  const stopLearning = useRef<AbortController | null>(null)
  useEffect(() => () => stopLearning.current?.abort(), [])
  const [full, setFull] = useState(false)
  const [hot, setHot] = useState<string | null>(null)

  const [caption, setCaption] = useState('')
  const addTag = useWrite(({ personId, label, box }: { personId?: string; label?: string; box: Box | null }) => api(`media/${id}/tags`, { json: { personId, label, box } }), refresh)
  const delTag = useWrite((tagId: string) => api(`tags/${tagId}`, { method: 'DELETE' }), refresh)
  const avatar = useWrite(({ personId, crop }: { personId: string; crop: Box }) => api(`persons/${personId}/avatar`, { method: 'PUT', json: { mediaId: id, crop } }))
  const meta = useWrite((p: Partial<Media>) => api(`media/${id}`, { method: 'PATCH', json: p }), refresh)
  const del = useWrite(() => api(`media/${id}`, { method: 'DELETE' }), refresh)

  const frac = (e: React.PointerEvent) => {
    const r = img.current!.getBoundingClientRect()
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }
  }

  const scanFaces = async () => {
    setScan('busy')
    try {
      const { findFaces } = await importRetry(() => import('@/lib/smart/face-client'))
      const found = (await findFaces(img.current!)).filter((f) => !m?.tags.some((tag) => tag.x !== null && overlap(f, tag as Box) > 0.3))
      setFaces(found)
      setGuesses([])
      setScan(found.length ? '' : 'none')
      if (found.length && recognizeOn && recognizeModel.status === 'ready') recognize(found)
    } catch (e) {
      console.error(e)
      setScan('error')
    }
  }

  /** Compares each face with the faces already tagged, only here in the browser. It suggests; a person decides. */
  const recognize = async (found: Box[]) => {
    const stop = (stopLearning.current = new AbortController())
    setLearnFailed(false)
    setLearning({ stage: 'model' })
    try {
      const { learnFaces, guessFaces } = await importRetry(() => import('@/lib/smart/face-id'))
      const all = await api<Media[]>('media')
      const known = await learnFaces(all.flatMap((x) => x.tags.map((tag) => ({ tag, mediaId: x.id, url: mediaUrl(x.id) }))), setLearning, stop.signal)
      const here = new Set(m?.tags.flatMap((tag) => (tag.x !== null && tag.personId) || []))
      setGuesses(await guessFaces(img.current!, found, known.filter((k) => !here.has(k.personId) && byId.has(k.personId)), stop.signal))
    } catch (e) {
      if ((e as Error).name !== 'AbortError') { console.error(e); setLearnFailed(true) }
    }
    setLearning(null)
  }

  if (!m) {
    return (
      <div className="relative flex min-h-96 items-center justify-center p-12">
        <DialogTitle className="sr-only">{t('photo')}</DialogTitle>
        <CloseButton className="absolute top-3 right-3" onClick={onClose} />
        <NoAnswer query={asked} shape="text" className="w-64 max-w-full" />
      </div>
    )
  }
  // The size the photo will take, known before a byte of it has come: nothing jumps when it does.
  const sized = m.width > 0 && m.height > 0
  const frame: React.CSSProperties | undefined = sized
    ? { width: `min(100%, max(${m.width}px, 240px), calc((var(--app-h) - 96px) * ${m.width / m.height}))`, aspectRatio: `${m.width} / ${m.height}`, ...(shot === 'here' ? {} : { backgroundImage: `url("${mediaUrl(id, 'thumb')}")`, backgroundSize: '100% 100%' }) }
    : undefined
  const boxes = m.tags.filter((tag) => tag.x !== null)

  // A phone held sideways is too low to stack the two: the words go beside the photo, as on a wide screen.
  return (
    <div className="grid md:grid-cols-[1fr_280px] md:pointer-coarse:grid-cols-[1fr_320px] max-h-[calc(var(--app-h)-48px)] [@media(max-height:500px)_and_(min-width:520px)]:grid-cols-[minmax(0,1fr)_280px] [@media(max-height:500px)_and_(min-width:520px)]:grid-rows-[minmax(0,1fr)]">
      <DialogTitle className="sr-only">{m.caption || m.originalName}</DialogTitle>
      <div className="bg-[#26221c] flex items-center justify-center relative min-h-[calc(var(--app-h)*.5)] p-4">
        <div
          className={cn('photo-stage relative inline-block select-none', sized ? 'bg-white/5' : 'min-h-40 min-w-40', canEdit && 'cursor-crosshair touch-none')}
          style={frame}
          aria-busy={shot === 'loading'}
          onPointerDown={(e) => {
            if (!canEdit || shot !== 'here' || (e.target as HTMLElement).closest('.tagbox, button')) return
            e.currentTarget.setPointerCapture(e.pointerId)
            setDrag(frac(e))
            setDraft(null)
          }}
          onPointerMove={(e) => {
            if (!drag) return
            const f = frac(e)
            setDraft({ x: Math.min(drag.x, f.x), y: Math.min(drag.y, f.y), w: Math.abs(f.x - drag.x), h: Math.abs(f.y - drag.y) })
          }}
          onPointerUp={() => {
            setDrag(null)
            if (draft && draft.w > 0.015 && draft.h > 0.015) setPick(draft)
            else setDraft(null)
          }}
        >
          <img key={attempt} ref={img} data-own-errors="" src={imageSource} alt={m.caption} draggable={false} onLoad={() => setShot('here')} onError={() => setShot('lost')}
            className={cn('block rounded-sm', sized ? 'size-full' : 'max-h-[calc(var(--app-h)-96px)] max-w-full', shot !== 'here' && 'opacity-0')} />
          {shot === 'loading' && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center" style={{ '--fb-a': '#f7f3ea', '--fb-b': '#d98b68' } as React.CSSProperties}>
              <Loader label={t('Loading…')} />
            </div>
          )}
          {shot === 'lost' && (
            <div data-photo-lost="" className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-sm bg-black/60 p-3 text-center text-sm text-white">
              <p role="alert">{t('This did not load. Check the connection.')}</p>
              <ActionButton action="retry" variant="secondary" size="sm" onClick={again}>{t('Try again')}</ActionButton>
            </div>
          )}
          {boxes.map((tag) => {
            const p = tag.personId ? byId.get(tag.personId) : undefined
            return (
              <div key={tag.id} className={cn('tagbox', hot === tag.id && 'show')} style={pos(tag as Box)} onClick={() => { if (p) { onClose(); focus(p.id, { center: true }) } }}>
                <span className="tagname">{p ? personName(p) || t('Hidden_neuter') : tag.label || t('No caption')}</span>
              </div>
            )
          })}
          {faces.map((f, i) => (
            <div key={i} className={cn('tagbox suggest', faces.length > 6 && !guesses[i] && 'quiet')} style={pos(f)} title={faces.length > 6 ? t('Who is this?') : undefined} onClick={() => setPick(f)}>
              <span className="tagname">{guesses[i] && byId.has(guesses[i]!.personId) ? `${personName(byId.get(guesses[i]!.personId)!)}?` : t('Who is this?')}</span>
            </div>
          ))}
          {draft && <div className="tagbox show" style={pos(draft)} />}
        </div>
        {list && list.length > 1 && (
          <>
            <IconButton action="previous" size="lg" className="absolute left-2 top-1/2 -translate-y-1/2 text-white/70 hover:bg-white/10 hover:text-white" onClick={() => setIndex((index - 1 + list.length) % list.length)} />
            <IconButton action="next" size="lg" className="absolute right-2 top-1/2 -translate-y-1/2 text-white/70 hover:bg-white/10 hover:text-white" onClick={() => setIndex((index + 1) % list.length)} />
          </>
        )}
      </div>

      <div className="flex flex-col p-4 gap-3 text-sm overflow-auto">
        {/* Stays while the words are scrolled: on a phone it is the only way to close the window. */}
        <div className="sticky -top-4 z-10 -mx-4 -mt-4 flex shrink-0 justify-end gap-0.5 bg-background px-3 pt-3">
          <DialogControl kind="fullscreen" label={t('Full screen')} aria-haspopup="dialog" aria-expanded={full} onClick={() => setFull(true)} />
          {canEdit && <DialogControl action="delete" label={t('Delete')} onClick={async () => { if (await confirm(t('Delete this photo? You can undo it in History.'), t('Delete'))) { await del.mutateAsync(); qc.invalidateQueries({ queryKey: qk.pages }); onClose() } }} />}
          <CloseButton onClick={onClose} />
        </div>
        <MetaField readOnly={!canEdit} className="font-serif text-base" placeholder={t('Caption')} value={m.caption} onSave={(caption) => meta.mutate({ caption })} />
        <div className="flex gap-2 text-ink-soft">
          <DateField readOnly={!canEdit} placeholder={t('e.g. 1978')} value={m.date} onSave={(date) => meta.mutate({ date })} />
          <MetaField readOnly={!canEdit} placeholder={t('e.g. Boston')} value={m.place} onSave={(place) => meta.mutate({ place })} />
        </div>

        <div className="flex flex-col gap-1">
          {m.tags.map((tag) => {
            const p = tag.personId ? byId.get(tag.personId) : undefined
            if (tag.personId && !p) return null
            return (
              <div key={tag.id} onMouseEnter={() => setHot(tag.id)} onMouseLeave={() => setHot(null)} className="group flex items-center gap-2 rounded-md hover:bg-muted px-1 py-0.5">
                {p ? (
                  <Button variant="bare" className="flex items-center gap-2 min-w-0 flex-1 text-left" onClick={() => { onClose(); focus(p.id, { center: true }) }}>
                    <Mini person={p} /> <span className="min-w-0 break-anywhere">{personName(p) || t('Hidden_neuter')}</span>
                  </Button>
                ) : <span className="min-w-0 flex-1 truncate">{tag.label || t('No caption')}</span>}
                {canEdit && p && tag.x !== null && <IconButton icon={UserRound} size="xs" reveal aria-label={t('Set as avatar')} onClick={() => avatar.mutate({ personId: p.id, crop: squareCrop(tag as Box, m.width, m.height) })} />}
                {canEdit && <IconButton action="remove" size="xs" tone="danger" reveal aria-label={t('Remove')} onClick={() => delTag.mutate(tag.id)} />}
              </div>
            )
          })}
        </div>

        {canEdit && (
          <>
            <PersonPopover
              open={!!pick}
              onOpenChange={(o) => { if (!o) { setPick(null); setDraft(null) } }}
              exclude={m.tags.filter((tag) => tag.x !== null).flatMap((tag) => tag.personId ?? [])}
              onPick={(personId) => {
                addTag.mutate({ personId, box: pick })
                setGuesses((g) => g.filter((_, j) => faces[j] !== pick))
                setFaces((f) => f.filter((x) => x !== pick))
                setDraft(null)
                setPick(null)
              }}
            >
              <span className="text-xs text-ink-faint">{t('Draw around a face to tag a person')}</span>
            </PersonPopover>
            {pick && (
              <form className="flex gap-1.5" onSubmit={(e) => {
                e.preventDefault()
                const label = caption.trim()
                if (!label) return
                addTag.mutate({ label, box: pick })
                setGuesses((g) => g.filter((_, j) => faces[j] !== pick))
                setFaces((f) => f.filter((x) => x !== pick))
                setDraft(null)
                setPick(null)
                setCaption('')
              }}>
                <Input aria-label={t('Caption, no card')} placeholder={t('Caption, no card')} className="flex-1" value={caption} onChange={(e) => setCaption(e.target.value)} />
                <Button variant="secondary" disabled={!caption.trim()}>{t('Add caption')}</Button>
              </form>
            )}
            {findOn && findModel.status === 'ready' && <Button variant="secondary" className="self-start" disabled={scan === 'busy' || shot !== 'here'} onClick={scanFaces}><ScanFace size={14} /> {t('Find faces')}{scan === 'busy' && '…'}</Button>}
            {findOn && <ModelPrompt pack="faces">{t('To have the app find faces in photos, download the model. It runs in this browser, and photos go nowhere.')}</ModelPrompt>}
            {learning && (
              <p role="status" className="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
                {learning.stage === 'model' ? t('Getting the recognition model ready…') : `${t('Comparing with tagged faces')}: ${learning.done} ${t('of')} ${learning.total}`}
                <Button variant="link" onClick={() => stopLearning.current?.abort()}>{t('Stop')}</Button>
              </p>
            )}
            {learnFailed && <p className="text-xs text-destructive">{t('Could not start the recognition model')}</p>}
            {faces.map((f, i) => {
              const g = guesses[i]
              const p = g && byId.get(g.personId)
              if (!p) return null
              return (
                <div key={i} className="flex flex-wrap items-center gap-2 rounded-lg bg-muted px-2 py-1.5 text-xs">
                  <Mini person={p} /> <span className="min-w-0 flex-1">{t('This looks like')} {personName(p)}</span>
                  <Button variant="secondary" size="xs" onClick={() => { addTag.mutate({ personId: p.id, box: f }); setFaces((all) => all.filter((x) => x !== f)); setGuesses((all) => all.filter((_, j) => j !== i)) }}>{t('Yes')}</Button>
                  <Button variant="bar" size="xs" onClick={() => setGuesses((all) => all.map((x, j) => (j === i ? null : x)))}>{t('No')}</Button>
                </div>
              )
            })}
            {scan === 'none' && <p className="text-xs text-ink-faint">{t('No faces found')}</p>}
            {scan === 'error' && <p className="text-xs text-destructive">{t('Could not start the recognition model')}</p>}
          </>
        )}
      </div>

      <Lightbox
        open={full}
        close={() => setFull(false)}
        plugins={[Zoom]}
        slides={full ? (demo ? [id] : list ?? [id]).map((x) => ({ src: x === id ? imageSource : mediaUrl(x) })) : []}
        index={demo ? 0 : list ? index : 0}
        on={{ view: ({ index: i }) => { if (!demo && list) setIndex(i) } }}
        carousel={{ preload: 1, finite: demo || !list || list.length < 2 }}
      />
    </div>
  )
}

/** What a list already on this device says of this photo. */
function listed(qc: QueryClient, id: string): Media | undefined {
  for (const [, list] of qc.getQueriesData<Media[]>({ queryKey: qk.media })) {
    const found = Array.isArray(list) ? list.find((x) => x.id === id) : undefined
    if (found) return found
  }
}

const pos = (b: Box): React.CSSProperties => ({ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` })

function MetaField({ value, onSave, placeholder, className, readOnly }: { value: string; onSave: (v: string) => void; placeholder: string; className?: string; readOnly: boolean }) {
  const [v, setV] = useState(value)
  useEffect(() => setV(value), [value])
  return <Input variant="inline" aria-label={placeholder} className={className} readOnly={readOnly} value={v} placeholder={readOnly ? '' : placeholder} onChange={(e) => setV(e.target.value)} onBlur={() => v !== value && onSave(v)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
}
