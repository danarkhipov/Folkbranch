'use client'
import { pressable } from './ui/pressable'
import { CloseButton, DialogControl, IconButton } from '@/components/ui/icon-button'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { ScanFace, UserRound, UserRoundPlus } from 'lucide-react'
import Lightbox from 'yet-another-react-lightbox'
import Zoom from 'yet-another-react-lightbox/plugins/zoom'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { api, mediaUrl, useApp, useWrite, useT } from '@/lib/client'
import { activeApiTransport } from '@/lib/api-transport'
import { resolveDemoFileUrl } from '@/lib/browser-demo/media-url'
import { overlap, squareCrop } from '@/lib/faces'
import { useModel } from '@/lib/smart/models'
import { useSmart } from '@/lib/smart/settings'
import { ModelPrompt } from './model-prompt'
import type { FaceProgress, Guess } from '@/lib/smart/face-id'
import { cn } from '@/lib/utils'
import { personName, type Box, type Media, type Person } from '@/lib/types'
import { Mini, PersonPopover } from './person-pickers'
import { PhotoCopyTools } from './person-photos/copy'
import { PhotoDetails, type SavePhoto } from './person-photos/details'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { ActionButton } from '@/components/ui/action-button'
import { qk } from '@/lib/query-keys'
import { importRetry } from '@/lib/import-retry'
import { NoAnswer } from '@/components/ui/no-answer'
import { Loader } from '@/components/ui/loader'
import { Notice } from '@/components/ui/notice'

export function PhotoDialog({ state, onClose }: { state: { id: string; list?: string[] } | null; onClose: () => void }) {
  const { t, canEdit, confirm } = useApp()
  const demo = !!activeApiTransport()
  const [current, setCurrent] = useState(state)
  const id = current?.id ?? ''
  const list = current?.list
  const index = Math.max(0, list?.indexOf(id) ?? 0)
  const [full, setFull] = useState(false)
  const save = useRef<SavePhoto>(null)
  const cancelCopy = useRef<HTMLButtonElement>(null)
  const leaving = useRef(false)
  const qc = useQueryClient()
  const asked = useQuery({ queryKey: qk.photo(id), enabled: !!id, queryFn: () => api<Media>(`media/${id}`), placeholderData: () => listed(qc, id) })
  const m = asked.data
  const del = useWrite(() => api(`media/${id}`, { method: 'DELETE' }), [['photo', id], ['media'], ['pages']])
  const leave = async (action: () => void | Promise<void>) => {
    if (leaving.current) return
    leaving.current = true
    try {
      if (!save.current || await save.current()) await action()
    } finally { leaving.current = false }
  }
  // Opening another selection must pass the same save barrier as stepping within this one.
  const replace = useEffectEvent(() => {
    if (state && current !== state) void leave(() => { setFull(false); setCurrent(state) })
  })
  useEffect(() => { replace() }, [state])
  const close = () => { void leave(onClose) }
  const remove = () => leave(async () => {
    if (!await confirm(t('Delete this photo? You can undo it in History.'), t('Delete'))) return
    try { await del.mutateAsync(); onClose() } catch { /* useWrite reports the error */ }
  })
  const step = (by: number) => {
    if (list && list.length > 1) void leave(() => setCurrent({ id: list[(index + by + list.length) % list.length], list }))
  }
  return (
    <Dialog open={!!state} onOpenChange={(open) => { if (!open && !full) close() }}>
      <DialogContent size="photo" flush showCloseButton={false} className="grid-rows-[auto_minmax(0,1fr)]" onEscapeKeyDown={(e) => {
        if (!full && cancelCopy.current) { e.preventDefault(); cancelCopy.current.click() }
      }} onKeyDown={(e) => {
        if (full || !list || list.length < 2 || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
        const el = e.target as HTMLElement
        if (!e.currentTarget.contains(el) || el.closest('[data-photo-copy],textarea,input,select,[role=combobox],[contenteditable]')) return
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); step(e.key === 'ArrowLeft' ? -1 : 1) }
      }}>
        <div className="flex min-w-0 items-center justify-between border-b border-border px-1 py-1 sm:px-2">
          <div className="flex min-w-0 items-center">
            {list && list.length > 1 && <>
              <DialogControl action="previous" label={t('Previous photo')} onClick={() => step(-1)} />
              <span className="text-xs tabular-nums text-ink-soft" aria-live="polite">{index + 1} / {list.length}</span>
              <DialogControl action="next" label={t('Next photo')} onClick={() => step(1)} />
            </>}
            <DialogTitle className={cn('truncate px-2 text-sm', list && list.length > 1 && 'max-sm:sr-only')}>{m?.originalName || t('photo')}</DialogTitle>
          </div>
          <div className="flex shrink-0 items-center sm:gap-1">
            {m && <DialogControl kind="fullscreen" label={t('Full screen')} aria-haspopup="dialog" aria-expanded={full} onClick={() => leave(() => setFull(true))} />}
            {m && canEdit && !demo && <DialogControl action="delete" label={t('Delete')} onClick={remove} />}
            <CloseButton onClick={close} />
          </div>
        </div>
        {m ? <Photo key={id} cancelCopy={cancelCopy} m={m} saveRef={save} leave={leave} onClose={onClose} /> :
          <div className="flex min-h-48 items-center justify-center p-6"><NoAnswer query={asked} shape="text" className="w-64 max-w-full" /></div>}
        <Lightbox open={full} close={() => setFull(false)} plugins={[Zoom]}
          slides={full ? (demo ? [id] : list ?? [id]).map((x) => ({ src: mediaUrl(x) })) : []}
          index={demo ? 0 : list ? index : 0}
          on={{ view: ({ index: i }) => { if (full && !demo && list && list[i] !== id) setCurrent({ id: list[i], list }) } }}
          carousel={{ preload: 1, finite: demo || !list || list.length < 2 }} />
      </DialogContent>
    </Dialog>
  )
}

function usePhotoSource(id: string, demo: boolean) {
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
    if (!demo) return
    let current = true
    void resolveDemoFileUrl(`/api/v1/media/${id}/file?size=medium`).then((url) => {
      if (current && url) setLocalImage(url)
    }).catch(() => { if (current) setLocalImage('') })
    return () => { current = false }
  }, [demo, id])
  const imageSource = demo && localImage ? localImage : mediaUrl(id)
  return { shot, setShot, attempt, again, imageSource }
}

function Photo({ m, cancelCopy, saveRef, leave, onClose }: { m: Media; cancelCopy: React.Ref<HTMLButtonElement>; saveRef: React.Ref<SavePhoto>; leave: (action: () => void) => void; onClose: () => void }) {
  const { t, canEdit: canWrite, byId, focus, me } = useApp()
  const { id } = m
  const demo = !!activeApiTransport()
  const canEdit = canWrite && !demo
  const visit = (personId: string) => leave(() => { onClose(); focus(personId, { center: true }) })
  const { shot, setShot, attempt, again, imageSource } = usePhotoSource(id, demo)
  const refresh = [['photo', id], ['media']]
  const img = useRef<HTMLImageElement>(null)
  const [copy, setCopy] = useState<0 | 1 | null>(null)
  const copying = canEdit && copy !== null
  const [marking, setMarking] = useState(false)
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
  const [hot, setHot] = useState<string | null>(null)

  const [caption, setCaption] = useState('')
  const addTag = useWrite(({ personId, label, box }: { personId?: string; label?: string; box: Box | null }) => api(`media/${id}/tags`, { json: { personId, label, box } }), refresh)
  const delTag = useWrite((tagId: string) => api(`tags/${tagId}`, { method: 'DELETE' }), refresh)
  const avatar = useWrite(({ personId, crop }: { personId: string; crop: Box }) => api(`persons/${personId}/avatar`, { method: 'PUT', json: { mediaId: id, crop } }))
  const frac = (e: React.PointerEvent) => {
    const r = img.current!.getBoundingClientRect()
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }
  }

  const scanFaces = async () => {
    setScan('busy')
    try {
      const { findFaces } = await importRetry(() => import('@/lib/smart/face-client'))
      const found = (await findFaces(img.current!)).filter((f) => !m.tags.some((tag) => tag.x !== null && overlap(f, tag as Box) > 0.3))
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
      const known = await learnFaces(me.id, all.flatMap((x) => x.tags.map((tag) => ({ tag, mediaId: x.id, url: mediaUrl(x.id) }))), setLearning, stop.signal)
      const here = new Set(m.tags.flatMap((tag) => (tag.x !== null && tag.personId) || []))
      setGuesses(await guessFaces(img.current!, found, known.filter((k) => !here.has(k.personId) && byId.has(k.personId)), stop.signal))
    } catch (e) {
      if ((e as Error).name !== 'AbortError') { console.error(e); setLearnFailed(true) }
    }
    setLearning(null)
  }

  const sized = m.width > 0 && m.height > 0
  const padding = canEdit ? 80 : 24
  const frame: React.CSSProperties | undefined = sized
    ? { width: `min(100%, max(${m.width}px, 360px), calc((var(--photo-h) - ${padding}px) * ${m.width / m.height}))`, aspectRatio: `${m.width} / ${m.height}`, ...(shot === 'here' ? {} : { backgroundImage: `url("${mediaUrl(id, 'thumb')}")`, backgroundSize: '100% 100%' }) }
    : undefined
  const boxes = m.tags.filter((tag) => tag.x !== null)
  return (
    <div className="grid min-h-0 max-h-[calc(var(--app-h)-92px)] grid-rows-[auto_minmax(0,1fr)] [--photo-h:calc(var(--app-h)*.39)] md:grid-cols-[minmax(0,1fr)_344px] md:grid-rows-[minmax(0,1fr)] md:[--photo-h:calc(var(--app-h)-92px)] [@media(max-height:500px)_and_(min-width:520px)]:grid-cols-[minmax(0,1fr)_300px] [@media(max-height:500px)_and_(min-width:520px)]:grid-rows-[minmax(0,1fr)] [@media(max-height:500px)_and_(min-width:520px)]:[--photo-h:calc(var(--app-h)-92px)]">
      <div className={cn('flex min-h-0 min-w-0 flex-col items-center justify-center bg-[#26221c]', !copying && 'gap-3 p-3')}>
        <div
          className={cn('photo-stage relative inline-block select-none', sized ? 'bg-white/5' : 'min-h-40 min-w-40', marking && 'cursor-crosshair touch-none', copying && 'hidden')}
          style={frame}
          aria-busy={shot === 'loading'}
          onPointerDown={(e) => {
            if (!canEdit || !marking || !e.isPrimary || e.button !== 0 || shot !== 'here' || (e.target as HTMLElement).closest('.tagbox, button')) return
            e.currentTarget.setPointerCapture(e.pointerId)
            setDrag(frac(e))
            setDraft(null)
          }}
          onPointerMove={(e) => {
            if (!drag) return
            const f = frac(e)
            setDraft({ x: Math.min(drag.x, f.x), y: Math.min(drag.y, f.y), w: Math.abs(f.x - drag.x), h: Math.abs(f.y - drag.y) })
          }}
          onPointerCancel={() => { setDrag(null); setDraft(null) }}
          onPointerUp={() => {
            if (!drag) return
            setDrag(null)
            if (draft && draft.w > 0.015 && draft.h > 0.015) setPick(draft)
            else setDraft(null)
          }}
        >
          <img key={attempt} ref={img} data-own-errors="" src={imageSource} alt={m.caption || t('photo')} draggable={false} onLoad={() => setShot('here')} onError={() => setShot('lost')}
            className={cn('block rounded-sm', sized ? 'size-full' : canEdit ? 'max-h-[calc(var(--photo-h)-80px)] max-w-full' : 'max-h-[calc(var(--photo-h)-24px)] max-w-full', shot !== 'here' && 'opacity-0')} />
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
            const who = p ? personName(p) || t('Hidden_neuter') : tag.label || t('No caption')
            return (
              <div key={tag.id} className={cn('tagbox', hot === tag.id && 'show')} style={pos(tag as Box)} {...(p ? pressable(() => visit(p.id), who) : {})}>
                <span className="tagname">{who}</span>
              </div>
            )
          })}
          <FaceMarks faces={faces} guesses={guesses} byId={byId} onPick={setPick} />
          {draft && <div className="tagbox show" style={pos(draft)} />}
        </div>
        {canEdit && <PhotoCopyTools photo={m} start={copy} onStart={setCopy} cancelRef={cancelCopy}
          disabled={shot !== 'here' || marking || !!pick || !!drag} />}
      </div>
      <div className="flex min-h-0 min-w-0 flex-col gap-3 overflow-auto p-4 text-sm">
        <PhotoDetails photo={m} readOnly={!canEdit} saveRef={saveRef} />
        <div className="flex flex-col gap-1">
          {(m.tags.length > 0 || canEdit) && <h3 className="text-xs font-medium text-ink-soft">{t('People in this photo')}</h3>}
          {m.tags.map((tag) => {
            const p = tag.personId ? byId.get(tag.personId) : undefined
            if (tag.personId && !p) return null
            return (
              <div key={tag.id} onMouseEnter={() => setHot(tag.id)} onMouseLeave={() => setHot(null)} className="group flex items-center gap-2 rounded-md hover:bg-muted px-1 py-0.5">
                {p ? (
                  <Button variant="bare" className="flex items-center gap-2 min-w-0 flex-1 text-left" onClick={() => visit(p.id)}>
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
            <Button variant="secondary" size="sm" leading={UserRoundPlus} className="max-w-full self-start whitespace-normal text-left" aria-pressed={marking}
              disabled={copying || shot !== 'here'} onClick={() => setMarking(!marking)}>
              {marking ? t('Cancel') : t('Tag a person in a photo')}
            </Button>
            <PersonPopover
              open={!!pick}
              onOpenChange={(o) => { if (!o) { setPick(null); setDraft(null); setMarking(false) } }}
              exclude={m.tags.filter((tag) => tag.x !== null).flatMap((tag) => tag.personId ?? [])}
              onPick={(personId) => {
                addTag.mutate({ personId, box: pick })
                setGuesses((g) => g.filter((_, j) => faces[j] !== pick))
                setFaces((f) => f.filter((x) => x !== pick))
                setDraft(null)
                setPick(null)
              }}
            >
              <span className={cn('text-xs text-ink-soft', !marking && !pick && 'hidden')}>{t('Draw around a face to tag a person')}</span>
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
                setMarking(false)
                setCaption('')
              }}>
                <Input aria-label={t('Caption, no card')} placeholder={t('Caption, no card')} className="flex-1" value={caption} onChange={(e) => setCaption(e.target.value)} />
                <Button variant="secondary" disabled={!caption.trim()}>{t('Add caption')}</Button>
              </form>
            )}
            {findOn && findModel.status === 'ready' && <Button variant="secondary" className="self-start" disabled={copying || scan === 'busy' || shot !== 'here'} onClick={scanFaces}><ScanFace size={14} /> {t('Find faces')}{scan === 'busy' && '…'}</Button>}
            {findOn && <ModelPrompt compact pack="faces">{t('To have the app find faces in photos, download the model. It runs in this browser, and photos go nowhere.')}</ModelPrompt>}
            {learning && (
              <p role="status" className="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
                {learning.stage === 'model' ? t('Getting the recognition model ready…') : `${t('Comparing with tagged faces')}: ${learning.done} ${t('of')} ${learning.total}`}
                <Button variant="link" onClick={() => stopLearning.current?.abort()}>{t('Stop')}</Button>
              </p>
            )}
            {learnFailed && <Notice>{t('Could not start the recognition model')}</Notice>}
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
            {scan === 'none' && <p className="text-xs text-ink-soft">{t('No faces found')}</p>}
            {scan === 'error' && <Notice>{t('Could not start the recognition model')}</Notice>}
          </>
        )}
      </div>

    </div>
  )
}

/** What a list already on this device says of this photo. */
function listed(qc: QueryClient, id: string): Media | undefined {
  for (const [, list] of qc.getQueriesData<Media[]>({ queryKey: qk.media })) {
    const found = Array.isArray(list) ? list.find((x) => x.id === id) : undefined
    if (found) return found
  }
  return undefined
}

/** The faces found but not named yet, each a button that asks who it is, with the likely name on it. */
function FaceMarks({ faces, guesses, byId, onPick }: { faces: Box[]; guesses: (Guess | null)[]; byId: ReadonlyMap<string, Person>; onPick: (face: Box) => void }) {
  const t = useT()
  return faces.map((f, i) => {
    const likely = byId.get(guesses[i]?.personId ?? '')
    const who = likely ? `${personName(likely)}?` : t('Who is this?')
    return (
      <div key={i} className={cn('tagbox suggest', faces.length > 6 && !guesses[i] && 'quiet')} style={pos(f)} title={faces.length > 6 ? t('Who is this?') : undefined} {...pressable(() => onPick(f), who)}>
        <span className="tagname">{who}</span>
      </div>
    )
  })
}

const pos = (b: Box): React.CSSProperties => ({ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` })
