// Where the map's bars stand: clear of the timeline, the person card and the tool rail, read from the page and kept in CSS variables.
import { useEffect, useRef, type RefObject } from 'react'
import { appLeft, appRight } from '@/lib/app-box'
import { ASSISTANT_ROOM, CARD_MS } from './map-view-support'
/** Returns the ref for the bar's wrapper; `box` is the map's element. */
export function useMapRoom(box: RefObject<HTMLDivElement | null>, { assistantShown, focusId, cardOpen }: { assistantShown: boolean; focusId: string | null | undefined; cardOpen: boolean }) {
  const bar = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = bar.current?.firstElementChild as HTMLElement | null, map = box.current
    if (!el || !map) return
    const root = document.documentElement.style
    const measure = () => {
      const r = el.getBoundingClientRect(), mr = map.getBoundingClientRect()
      const top = Math.ceil(mr.bottom - r.top + 6)
      // Above the timeline stands the assistant's button (a viewer by link, or a person who turned it off, has none); the chronicle and the legend keep clear of it.
      root.setProperty('--map-timeline-top', `${top}px`)
      root.setProperty('--map-timeline-clearance', `${top + (assistantShown ? ASSISTANT_ROOM : 0)}px`)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    ro.observe(map)
    addEventListener('resize', measure)
    return () => { ro.disconnect(); removeEventListener('resize', measure); root.removeProperty('--map-timeline-clearance'); root.removeProperty('--map-timeline-top') }
  }, [assistantShown, box])

  // The person card on a wide screen: the bar keeps to the room left of it (a phone's card is a sheet below).
  useEffect(() => {
    const wrap = bar.current
    if (!wrap) return
    let ro: ResizeObserver | null = null, raf = 0, tries = 0
    const set = () => {
      const r = document.querySelector('aside.panel')?.getBoundingClientRect()
      const right = r?.width && r.left - appLeft() > (appRight() - appLeft()) * 0.35 ? Math.round(appRight() - r.left + 4) : 0
      wrap.style.setProperty('--map-card', `${right}px`)
    }
    const find = () => {
      const panel = document.querySelector('aside.panel')
      if (panel) { ro = new ResizeObserver(set); ro.observe(panel); set() } else if (tries++ < 60) raf = requestAnimationFrame(find); else set()
    }
    find()
    // The card slides in; where it ends up is known once it has.
    const late = setTimeout(set, CARD_MS + 50)
    addEventListener('resize', set)
    return () => { ro?.disconnect(); cancelAnimationFrame(raf); clearTimeout(late); removeEventListener('resize', set); wrap.style.removeProperty('--map-card') }
  }, [focusId, cardOpen])

  // The locate card stands on the rail's own axis, as wide as it is: where the rail is, it is read from the page.
  useEffect(() => {
    const root = document.documentElement
    const names = ['--rail-right', '--rail-w', '--rail-btn', '--rail-above', '--rail-below']
    let ro: ResizeObserver | undefined, mo: MutationObserver | undefined, raf = 0, tries = 0
    const rail = () => document.querySelector<HTMLElement>('.view-tools')
    const set = () => {
      const el = rail()
      if (!el) return
      const er = el.getBoundingClientRect()
      const host = (box.current ?? (el.offsetParent as HTMLElement | null) ?? root).getBoundingClientRect()
      root.style.setProperty('--rail-right', `${Math.round(host.right - er.right)}px`)
      root.style.setProperty('--rail-w', `${Math.round(er.width)}px`)
      // The side of one button of the rail: its thickness. A rail laid along the top (a phone) is wide, never a button as wide.
      root.style.setProperty('--rail-btn', `${Math.round(Math.min(er.width, er.height))}px`)
      root.style.setProperty('--rail-above', `calc(${Math.round(host.bottom - er.top + 8)}px + var(--scope-h, 0px))`)
      root.style.setProperty('--rail-below', `calc(${Math.round(er.bottom - host.top + 8)}px + var(--scope-h, 0px))`)
    }
    const find = () => {
      const el = rail()
      if (!el) { if (tries++ < 60) raf = requestAnimationFrame(find); return }
      ro = new ResizeObserver(set); ro.observe(el)
      mo = new MutationObserver(set); mo.observe(el, { attributes: true, attributeFilter: ['style'] })
      set()
    }
    find()
    addEventListener('resize', set)
    return () => {
      cancelAnimationFrame(raf); ro?.disconnect(); mo?.disconnect(); removeEventListener('resize', set)
      for (const n of names) root.style.removeProperty(n)
    }
  }, [box])
  return bar
}
