'use client'
// The way to a page inside other pages, over its title: "[icon] Biography / [icon] Trip 2", every page on the way a link, the page
// itself last and not a link. One line only: each name is cut with an ellipsis (the whole name in its tooltip), and when the whole
// path does not fit, the pages in the middle fold into "…", a menu of them, while the first page and the last two stay in sight.
import { Fragment, useLayoutEffect, useRef, useState } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useApp } from '@/lib/client'
import { ancestors } from '@/lib/page-tree'
import { cn } from '@/lib/utils'
import type { PageMeta } from '@/lib/types'
import { PageIcon } from './page-icon'

/** The widest a name is drawn before it is cut. */
const NAME_MAX = 176
/** What a folded "…" and a slash take. */
const FOLD = 40
const SLASH = 14

export function PageCrumbs({ pages, page, onOpen }: { pages: PageMeta[]; page: PageMeta; onOpen: (id: string) => void }) {
  const { t } = useApp()
  const path = [...ancestors(pages, page.id), page]
  const nav = useRef<HTMLElement>(null)
  const probe = useRef<HTMLOListElement>(null)
  const [hidden, setHidden] = useState(0)
  const key = path.map((p) => `${p.id}:${p.title}:${p.icon}`).join('|')

  // How many pages after the first fold into "…": measured on a copy of the path that is never cut, before the first paint.
  useLayoutEffect(() => {
    const el = nav.current
    const copy = probe.current
    if (!el || !copy) return
    const fit = () => {
      const widths = [...copy.children].map((c) => Math.min(NAME_MAX, (c as HTMLElement).getBoundingClientRect().width))
      const room = el.getBoundingClientRect().width
      const total = (skip: number) => widths.reduce((sum, w, i) => sum + (i > 0 && i <= skip ? 0 : w + SLASH), 0) + (skip ? FOLD : 0)
      // The first and the last always stay (each may still be cut); only the ones between them fold.
      let skip = 0
      const most = Math.max(0, widths.length - 2)
      while (skip < most && total(skip) > room) skip++
      setHidden(skip)
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [key])

  const name = (p: PageMeta) => p.title || t('Untitled')
  const link = (p: PageMeta) => (
    <a
      href={`#${p.id}`}
      title={name(p)}
      data-crumb={p.id}
      onClick={(e) => { e.preventDefault(); onOpen(p.id) }}
      className="flex h-7 min-w-0 items-center gap-1.5 rounded-md px-1.5 text-ink-faint hover:bg-muted hover:text-ink [@media(pointer:coarse)]:h-9"
    >
      <PageIcon icon={p.icon} /><span className="min-w-0 truncate">{name(p)}</span>
    </a>
  )
  const sep = <span aria-hidden className="flex-none px-0.5 text-ink-faint/60">/</span>
  const folded = path.slice(1, 1 + hidden)
  const shown = [path[0], ...path.slice(1 + hidden)]

  return (
    <nav ref={nav} aria-label={t('Where this page is')} data-page-crumbs="" className="relative min-w-0 flex-1">
      <ol className="flex min-w-0 flex-nowrap items-center text-sm">
        {shown.map((p, i) => {
          const last = p.id === page.id
          return (
            <Fragment key={p.id}>
              {i === 1 && folded.length > 0 && (
                <li className="flex flex-none items-center">
                  <Popover>
                    <PopoverTrigger asChild>
                      <button title={t('Pages on the way')} aria-label={t('Pages on the way')} data-crumb-fold="" className="flex h-7 flex-none items-center rounded-md px-1.5 text-ink-faint hover:bg-muted hover:text-ink [@media(pointer:coarse)]:h-9">…</button>
                    </PopoverTrigger>
                    <PopoverContent align="start" className="flex w-max min-w-48 max-w-[min(22rem,calc(100vw-1rem))] flex-col gap-0.5 p-1.5 text-sm">
                      {folded.map((f) => (
                        <button key={f.id} data-crumb-menu={f.id} title={name(f)} className="flex min-h-8 items-center gap-2 rounded-md px-2 text-start hover:bg-muted [@media(pointer:coarse)]:min-h-10" onClick={() => onOpen(f.id)}>
                          <PageIcon icon={f.icon} /><span className="min-w-0 break-words">{name(f)}</span>
                        </button>
                      ))}
                    </PopoverContent>
                  </Popover>
                  {sep}
                </li>
              )}
              <li className={cn('flex items-center', last ? 'min-w-20 flex-[0_1_auto]' : 'min-w-[4.5rem] flex-[0_100_auto]')} style={{ maxWidth: NAME_MAX + 40 }}>
                {last
                  ? (
                    <span aria-current="page" title={name(p)} className="flex h-7 min-w-0 items-center gap-1.5 px-1.5 font-medium text-ink [@media(pointer:coarse)]:h-9">
                      <PageIcon icon={p.icon} /><span className="min-w-0 truncate">{name(p)}</span>
                    </span>
                  )
                  : link(p)}
                {!last && sep}
              </li>
            </Fragment>
          )
        })}
      </ol>
      {/* The path as it would stand with nothing cut or folded, out of sight, to know how much of it fits. */}
      <ol ref={probe} aria-hidden className="pointer-events-none invisible absolute start-0 top-0 flex h-0 flex-nowrap overflow-hidden text-sm">
        {path.map((p) => (
          <li key={p.id} className="flex flex-none items-center whitespace-nowrap">
            <span className="flex h-7 items-center gap-1.5 px-1.5"><PageIcon icon={p.icon} /><span>{name(p)}</span></span>
          </li>
        ))}
      </ol>
    </nav>
  )
}
