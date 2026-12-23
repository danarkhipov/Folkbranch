'use client'
// Finding your place in one page of a biography: its contents from the headings, and the heading being read.
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useApp } from '@/lib/client'
import { cn } from '@/lib/utils'
import type { Heading } from '@/lib/page-tree'
import { scrollerOf } from './card-scroll'

const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Scrolls the page's box to a heading and lets it glow for a moment, so the eye finds it. */
export function goToHeading(box: HTMLElement | null, id: string) {
  const el = box?.querySelector<HTMLElement>(`.bn-editor [data-id="${CSS.escape(id)}"]`)
  if (!box || !el) return
  const { box: page, over } = scrollerOf(box)
  const top = el.getBoundingClientRect().top - page.getBoundingClientRect().top + page.scrollTop - over - 12
  page.scrollTo({ top, behavior: reduced() ? 'auto' : 'smooth' })
  if (!reduced()) el.animate?.([{ backgroundColor: 'rgb(164 80 46 / .12)' }, { backgroundColor: 'transparent' }], { duration: 1400, easing: 'ease-out' })
}

/** The heading the reader is in: the last one whose top has passed the top of the box. */
export function useActiveHeading(box: React.RefObject<HTMLElement | null>, headings: Heading[]) {
  const [active, setActive] = useState<string | null>(null)
  useEffect(() => {
    const el = box.current
    if (!el || !headings.length) return
    let frame = 0
    const measure = () => {
      frame = 0
      const top = el.getBoundingClientRect().top + 96
      let now: string | null = headings[0].id
      for (const h of headings) {
        const node = el.querySelector(`.bn-editor [data-id="${CSS.escape(h.id)}"]`)
        if (node && node.getBoundingClientRect().top <= top) now = h.id
      }
      setActive(now)
    }
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(measure) }
    onScroll()
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => { el.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame) }
  }, [box, headings])
  return active
}

/** The contents of one page: its headings, indented by level; a click goes there. */
export function Outline({ headings, active, onGo, className }: { headings: Heading[]; active?: string | null; onGo: (id: string) => void; className?: string }) {
  const { t } = useApp()
  const top = Math.min(...headings.map((h) => h.level))
  return (
    <nav aria-label={t('Contents')} className={className}>
      <ul className="flex flex-col">
        {headings.map((h) => (
          <li key={h.id}>
            <Button
              variant="ghost"
              size="xs"
              aria-current={active === h.id ? 'location' : undefined}
              className={cn('block h-auto min-h-7 w-full truncate rounded-md border-s-2 py-1 pe-2 text-start text-[13px] leading-snug hover:bg-transparent', active === h.id ? 'border-rust/70 text-ink' : 'border-transparent text-ink-faint hover:text-ink')}
              style={{ paddingInlineStart: 8 + (h.level - top) * 12 }}
              title={h.text}
              onClick={() => onGo(h.id)}
            >{h.text}</Button>
          </li>
        ))}
      </ul>
    </nav>
  )
}
