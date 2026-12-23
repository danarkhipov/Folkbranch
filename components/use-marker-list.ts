'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { otherFloatOpen } from '@/lib/floats'
import { createMarkerHover, IDLE, type HoverState, type MarkerHover, type Sample, type Zone } from '@/lib/marker-hover'
import type { MarkerListMode, MarkTipLine } from './graph-parts'
import type { MarkerListOpen } from './marker-list'

/** What a badge handed over when it was pointed at, tapped or focused: what its list will say, and the badge to grow out of. */
interface Badge { pill: HTMLElement; lines: MarkTipLine[]; personId: string; name: string; focusRow?: 'first' | 'last' }

/** The badge's person, from the card around it. */
/** How far past the list, over bare chart, the mouse may stray for a moment. */
const NEAR = 14
const personOf = (el: Element | null) => (el?.closest('.pcard') as HTMLElement | null)?.dataset.person ?? null

/**
 * Which card's marker list is open, driven by the state machine of lib/marker-hover.ts. The badges report the mouse
 * entering, moving over and leaving them, a tap and the keyboard; while a list is on, one window listener reports
 * where the mouse is, by what is under it, so the list goes the moment the mouse is over neither the badge nor the list.
 */
export function useMarkerList(graph: unknown) {
  const badges = useRef(new Map<string, Badge>())
  // The machine's state with the badge it names, taken as it changes, so that what is drawn never reads a ref.
  const [view, setView] = useState<{ state: HoverState; badge?: Badge }>({ state: IDLE })
  const machine = useRef<MarkerHover>(null!)
  machine.current ??= createMarkerHover((next) => setView({ state: next, badge: next.kind === 'open' || next.kind === 'pending-close' ? badges.current.get(next.pill) : undefined }))
  const state = view.state
  useEffect(() => () => machine.current.dispose(), [])

  /** What the pointer is over, by what is really under it: the open list and the way to it from its badge, a badge, or neither. */
  const zoneAt = useCallback((x: number, y: number): Zone => {
    const hit = document.elementFromPoint(x, y)
    const now = machine.current.state()
    if (now.kind !== 'idle' && 'pill' in now) {
      // On the list itself: what is really under the pointer, not a box around it, so the portrait beside it is not "the list".
      if (hit?.closest('.geno-list:not(.is-closing)')) return { kind: 'list' }
      // Allow time to cross the gap without treating a resting pointer on the portrait as part of the list.
      const list = document.querySelector('.geno-list:not(.is-closing)')?.getBoundingClientRect()
      const pill = badges.current.get(now.pill)?.pill.getBoundingClientRect()
      if (list && pill && !hit?.closest('.geno-mark, .ava, .cap')) {
        const gapLeft = Math.min(list.right, pill.right), gapRight = Math.max(list.left, pill.left)
        if (gapLeft < gapRight && x >= gapLeft && x <= gapRight &&
          y >= Math.min(list.top, pill.top) && y <= Math.max(list.bottom, pill.bottom)) return { kind: 'near' }
        const l = Math.max(list.left, pill.left), r = Math.min(list.right, pill.right)
        const gapTop = Math.min(list.bottom, pill.bottom), gapBottom = Math.max(list.top, pill.top)
        if (x >= l && x <= r && y >= gapTop && y <= gapBottom) return { kind: 'list' }
      }
    }
    const id = personOf(hit?.closest('.geno-mark') ?? null)
    if (id && badges.current.has(id)) return { kind: 'pill', pill: id }
    // A hand overshoots: a few pixels past the list over bare chart is not yet leaving (a person's card there is).
    if (now.kind !== 'idle' && 'pill' in now && !hit?.closest('.pcard, .geno-mark')) {
      const list = document.querySelector('.geno-list:not(.is-closing)')?.getBoundingClientRect()
      if (list && x >= list.left - NEAR && x <= list.right + NEAR && y >= list.top - NEAR && y <= list.bottom + NEAR) return { kind: 'near' }
    }
    return { kind: 'away' }
  }, [])

  // After a close the mouse may rest on its badge: watched for a moment, so that leaving it lets the badge open again.
  const [settling, setSettling] = useState(false)
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(settle.current), [])
  const listening = state.kind !== 'idle' || settling
  useEffect(() => {
    if (!listening) return
    const move = (e: PointerEvent) => { if (e.pointerType !== 'touch') machine.current.pointer(zoneAt(e.clientX, e.clientY), e.pointerType, { x: e.clientX, y: e.clientY, t: e.timeStamp }) }
    const gone = () => machine.current.pointer({ kind: 'away' })
    window.addEventListener('pointermove', move, { passive: true })
    document.documentElement.addEventListener('pointerleave', gone)
    return () => { window.removeEventListener('pointermove', move); document.documentElement.removeEventListener('pointerleave', gone) }
  }, [listening, zoneAt])

  const markList = useMemo<MarkerListOpen | null>(() => {
    const { state, badge } = view
    if (!badge) return null
    const mode: MarkerListMode = 'source' in state ? (state.source === 'hover' ? 'hover' : state.source === 'tap' ? 'pinned' : 'focus') : 'hover'
    return { pill: badge.pill, lines: badge.lines, personId: badge.personId, name: badge.name, mode, focusRow: badge.focusRow }
  }, [view])

  /** A badge was pointed at (`hover`), tapped or pressed (`pinned`) or focused from the keyboard (`focus`). */
  const openMarks = useCallback((pill: HTMLElement, lines: MarkTipLine[], mode: MarkerListMode, personId: string, name: string, focusRow?: 'first' | 'last', pointerType = 'mouse', sample?: Sample) => {
    // A mouse passing a badge does not close what the reader has open.
    if (mode === 'hover' && otherFloatOpen('marks')) return
    badges.current.set(personId, { pill, lines, personId, name, focusRow })
    if (mode === 'hover') machine.current.pointer({ kind: 'pill', pill: personId }, pointerType, sample)
    else if (mode === 'pinned') { machine.current.tap(personId); if (focusRow) setView((now) => (now.state.kind === 'open' ? { ...now, badge: badges.current.get(personId) } : now)) }
    else machine.current.key(personId)
  }, [])
  /** The mouse left a badge: onto its list, or away. */
  const leavePill = useCallback((x: number, y: number, pointerType: string, t?: number) => machine.current.pointer(zoneAt(x, y), pointerType, t === undefined ? undefined : { x, y, t }), [zoneAt])
  const leaveMarks = useCallback((pill: HTMLElement, to: HTMLElement | null) => {
    if (to?.closest?.('.geno-list')) return
    const id = personOf(pill)
    if (id) machine.current.blur(id)
  }, [])
  const closeMarks = useCallback((opts?: { refocus?: boolean; picked?: boolean }) => {
    const now = machine.current.state()
    const pill = 'pill' in now ? badges.current.get(now.pill)?.pill : undefined
    machine.current.close({ refocus: opts?.refocus, quiet: opts?.picked ? 700 : 0 })
    setSettling(true); clearTimeout(settle.current); settle.current = setTimeout(() => setSettling(false), 800)
    if (opts?.refocus && pill?.isConnected) pill.focus({ preventScroll: true })
  }, [])
  // The words were taken when the badge was pointed at: a change to the family closes them.
  useEffect(() => { machine.current.close() }, [graph])

  return { markList, openMarks, leavePill, leaveMarks, closeMarks }
}
