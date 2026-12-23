'use client'
// A person's face, wherever the app shows one: their photo, or the portrait drawn for them. While the photo is on its way, and
// when it does not come, a quiet silhouette of the same size stands in its place; the photo fades in over it, so nothing
// jumps, and no bare circle or broken-picture mark is ever seen. The look is in globals.css (.portrait); when a photo counts
// as here is told by the one watcher of pictures (lib/image-retry.ts).
import { useLayoutEffect, useRef, useState } from 'react'
import { avatarUrl } from '@/lib/client'
import { faceAvatar, waitingAvatar } from '@/lib/avatar'
import { pastPortrait } from '@/lib/avatar-tone'
import { chartFaces } from '@/lib/chart-faces'
import { pictureSeen } from '@/lib/image-retry'
import type { FaceKind } from '@/lib/graph/edge-paths'
import type { Person } from '@/lib/types'
import { cn } from '@/lib/utils'

/** Fills the box it is put in, or takes the size `className` gives it. `photo` off: the drawn portrait, whatever there is. */
export function Portrait({ person, photo = true, faces, lazy = true, className }: { person: Person; photo?: boolean; /** What stands for someone without a photo (the chart's choice); the drawn portrait when not said. */ faces?: FaceKind; lazy?: boolean; className?: string }) {
  const drawn = !photo || !person.avatarMediaId
  const src = drawn ? faceAvatar(person, faces) : avatarUrl(person)
  // A picture made on this page (the drawn one, the demo's) has nothing to wait for.
  const waits = src.startsWith('/api/')
  // One already shown on this page is shown at once, without fading in again. Keyed by the person: another person's face
  // never stands in for a moment, while a new photo of the same one takes over from the old.
  return (
    <span key={person.id} className={cn('portrait', className)} data-here={!waits || pictureSeen(src) ? '' : undefined}>
      {waits && <img src={waitingAvatar(person.sex)} alt="" aria-hidden draggable={false} className="portrait-wait" />}
      <img src={src} alt="" loading={lazy && waits ? 'lazy' : undefined} decoding={waits && !pictureSeen(src) ? 'async' : 'sync'} draggable={false} className={waits ? 'portrait-photo' : undefined} />
    </span>
  )
}

/**
 * A face on the chart, with its middle at `x`, `y` there. The photo is put in and made sharper by the chart's keeper
 * (lib/chart-faces.ts), not by React: zooming draws no card again. `far`: the card is seen from afar, with nothing but this.
 */
export function ChartPortrait({ person, photo = true, faces, far = false, x, y }: { person: Person; photo?: boolean; faces?: FaceKind; far?: boolean; x: number; y: number }) {
  const host = useRef<HTMLSpanElement>(null)
  // Once the portrait has been drawn in full it stays so: changing it for the plain one would only be more to draw.
  const [full, setFull] = useState(!far)
  if (!far && !full) setFull(true)
  const src = photo && person.avatarMediaId ? avatarUrl(person) : null
  const past = !person.living
  const url = src?.startsWith('/api/') ? src + (past ? '&tone=past' : '') : null
  const { id } = person, gone = !person.avatarMediaId
  useLayoutEffect(() => {
    if (gone) chartFaces().forget(id)
    return url ? chartFaces().hold(host.current!, { id, url, x, y }) : undefined
  }, [id, url, gone, x, y])
  const wait = waitingAvatar(person.sex)
  const drawn = () => { const own = faceAvatar(person, faces, !full); return past ? pastPortrait(own) : own }
  return (
    <span key={url ? 'photo' : 'drawn'} ref={host} className="portrait" data-here={url ? undefined : ''} style={url && far ? { backgroundImage: `url("${wait}")` } : undefined}>
      {url ? !far && <img src={wait} alt="" aria-hidden draggable={false} className="portrait-wait" /> : <img src={src ?? drawn()} alt="" decoding="sync" draggable={false} className={src && past ? 'past' : undefined} />}
    </span>
  )
}
