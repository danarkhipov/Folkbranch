'use client'
// Each window's own frame while its file is on the way: the same size, place and heading (components/ui/window-skeleton.tsx).
// The classes copy the window's; tests/ui/window-shell.mjs holds frame and window to the same rectangle.
import { assistantAside } from './assistant-dock'
import { cardSize } from './panel-size'
import { QUICK_CHOICES, QUICK_TITLE, quickRelative } from './quick-titles'
import { CloseButton, DialogControl } from '@/components/ui/icon-button'
import { AsideFrame, DialogFrame, FrameBody, FrameTitle, SheetFrame, type FrameProps, type WindowFrame } from '@/components/ui/window-skeleton'
import { frameUp } from '@/components/ui/window-swap'
import { useApp, type QuickType } from '@/lib/client'
import { Portrait } from './portrait'
import { cardTabs, homeTab } from './card-tabs'
import { useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { SEGMENT, SEGMENT_TRACK } from '@/components/ui/segmented'
import { useStrip } from '@/components/ui/strip'
import { pendingCardTab } from '@/lib/card-tab'
import { useTellCard } from '@/lib/follow-card'
import { qk } from '@/lib/query-keys'
import { personName, type PageMeta, type Person } from '@/lib/types'
import { cn } from '@/lib/utils'

const WIDE = (px: number) => `max-w-[min(${px}px,calc(var(--app-w)-32px))] sm:max-w-[min(${px}px,calc(var(--app-w)-32px))]`

/** A plain window: heading, the mark in the middle. */
const dialog = (title: (frame: FrameProps) => string, box: string): WindowFrame => function frame(f) {
  return (
    <DialogFrame title={title(f)} box={box} close={f.close} heading={<FrameTitle>{title(f)}</FrameTitle>}>
      <FrameBody>{f.body}</FrameBody>
    </DialogFrame>
  )
}

const sheet = (title: (frame: FrameProps) => string, width: string): WindowFrame => function frame(f) {
  return <SheetFrame title={title(f)} className={cn(width, '!bg-[#fffdf8]')} close={f.close}>{f.body}</SheetFrame>
}

const search: WindowFrame = (f) => (
  <DialogFrame title={f.t('Search people')} close={f.close} closeClass="top-0 right-0" box="h-[506px] pointer-coarse:h-[518px] max-w-xl gap-0 overflow-hidden p-0 sm:max-w-xl max-sm:top-3 max-sm:translate-y-0"
    heading={<div className="flex h-12 flex-none items-center truncate border-b border-border pr-14 pl-3 text-sm text-ink-faint">{f.t('Name, date, place, job, "Ivan\'s wife"…')}</div>}>
    <FrameBody>{f.body}</FrameBody>
  </DialogFrame>
)

// The list on the left, or the whole width on a narrow phone: laid out by the window's own width, like the window itself.
const settings: WindowFrame = (f) => (
  <DialogFrame title={f.t('Settings')} close={f.close} closeClass="top-1 right-2"
    box="settings-window @container/dialog h-[min(680px,calc(var(--app-h)-32px))] w-[calc(100%-2rem)] max-w-4xl gap-0 overflow-hidden p-0 sm:max-w-4xl max-[480px]:h-[calc(var(--app-h)-16px)] max-[480px]:max-h-[calc(var(--app-h)-16px)] max-[480px]:w-[calc(100%-1rem)]">
    <div className="flex min-h-0 flex-1 flex-col @[35rem]/dialog:flex-row">
      <div className="flex-none p-2 @[35rem]/dialog:w-14 @[35rem]/dialog:border-r @[35rem]/dialog:border-border @[35rem]/dialog:bg-muted/40 @[45rem]/dialog:w-[230px]">
        {/* The same two headings as the window's: a row with the X over the list on a phone, a plain one over the wide list. */}
        <div className="-mx-2 flex min-h-8 items-center pl-[18px] pointer-coarse:min-h-11 @[35rem]/dialog:hidden"><h2 className="font-serif text-lg font-medium">{f.t('Settings')}</h2></div>
        <h2 className="hidden px-2 pt-1.5 pb-2 font-serif text-lg font-medium @[45rem]/dialog:block">{f.t('Settings')}</h2>
      </div>
      <FrameBody>{f.body}</FrameBody>
    </div>
  </DialogFrame>
)

function QuickFrame(f: FrameProps) {
  const { byId, family, graph } = useApp()
  const state = f.props.state as { type: QuickType | null; to: string | null } | null
  const relative = quickRelative(state?.type, state?.to, byId, family)
  const target = state?.to ? byId.get(state.to) : undefined
  // What stands under the heading besides the two fields: father or mother, son or daughter; and for a child the other parent.
  const child = relative === 'son' || relative === 'daughter'
  const rows = !state?.type || !QUICK_CHOICES[state.type] ? 0 : child && !!target && (family.spouses.get(target.id) ?? []).length ? 2 : 1
  const title = relative ? f.t(QUICK_TITLE[relative]) : f.t(graph.persons.length ? 'A new person, no relation yet' : 'First person in the archive')
  return (
    <DialogFrame title={title} box={cn('max-w-sm gap-3', rows === 2 ? 'h-[331px] pointer-coarse:h-[371px]' : rows === 1 ? 'h-[287px] pointer-coarse:h-[319px]' : relative ? 'h-[243px] pointer-coarse:h-[259px]' : 'h-[260px]')} close={f.close}
      heading={<FrameTitle>{title}{target && <span className="mt-0.5 block font-sans text-xs font-normal text-ink-soft">{personName(target)}</span>}</FrameTitle>}>
      <FrameBody>{f.body}</FrameBody>
    </DialogFrame>
  )
}

/**
 * The person's card: who it is, at once, in the place and size the card will have. The head is the card's own grid
 * (globals.css, .person-card-header) and the tabs are the card's own line, with the one it will open on: neither moves when the card takes over.
 */
function CardFrame(f: FrameProps) {
  const person = f.props.person as Person
  const { graph, me, canEdit } = useApp()
  const { width, height } = cardSize()
  const name = personName(person) || f.t('Untitled')
  // Taking over from a frame that was already up (a failed load retried), it does not come in again.
  const still = frameUp()
  const words = [person.givenName, person.patronymic, person.surname].filter(Boolean)
  const qc = useQueryClient()
  const home = pendingCardTab(person.id) ?? homeTab(person, graph, canEdit, qc.getQueryData<PageMeta[]>(qk.pagesOf(person.id)))
  const row = useRef<HTMLDivElement>(null)
  useStrip(row, home)
  const box = useRef<HTMLElement>(null)
  useTellCard(box)
  return (
    <AsideFrame ref={box} label={name} className={cn('panel', still && 'panel-still')} style={{ '--panel-w': `${width}px`, '--panel-h': `${height}px` } as React.CSSProperties} header={
      <>
        <header className="person-card-header">
          <div className="pch-ava"><span className="block size-12 flex-none overflow-hidden rounded-full bg-muted shadow-[0_0_0_3px_#fffdf8,0_2px_10px_rgb(60_45_20/.25)]"><Portrait person={person} lazy={false} /></span></div>
          <div className="pch-name"><div className="pch-name-box overflow-hidden"><div className="pch-name-text flex flex-wrap items-baseline gap-x-1.5">{words.length ? words.map((w, i) => <span key={i} className="pe-[.15em]">{w}</span>) : name}</div></div></div>
          <div className="pch-ctl">
            <DialogControl kind="expand" label={f.t('Expand')} disabled />
            <DialogControl action="more" label={f.t('More')} disabled />
            {f.close && <CloseButton onClick={f.close} />}
          </div>
        </header>
        <div aria-hidden="true" className="panel-tabstrip">
          <div className="strip-box"><div ref={row} className={cn(SEGMENT_TRACK, 'strip panel-tabs justify-start')}>
            {cardTabs(person, graph, me, canEdit).map(([id, key]) => <span key={id} className={cn(SEGMENT, 'strip-item px-2')} data-state={id === home ? 'active' : undefined}>{f.t(key)}</span>)}
          </div></div>
        </div>
      </>
    }>{f.body}</AsideFrame>
  )
}

const assistant: WindowFrame = (f) => {
  const { open, width, dock } = f.props as { open: boolean; width: number; dock: number }
  return (
    <AsideFrame label={f.t('Assistant')} {...assistantAside(open, width, dock)} header={
      <header className="flex items-center gap-1 border-b border-border py-1 pl-3 pr-1">
        <h2 className="flex-1 font-serif text-lg font-medium">{f.t('Assistant')}</h2>
        {f.close && <CloseButton onClick={f.close} />}
      </header>
    }>{f.body}</AsideFrame>
  )
}

/** A window as large as the screen, its heading one row with the close button in it. */
const wide = (title: (f: FrameProps) => string): WindowFrame => function WideFrame(f) {
  return <DialogFrame title={title(f)} close={f.close} closeClass="top-1.5 right-2" heading={<div className="flex min-h-(--print-head) flex-none items-center border-b border-border py-1.5 pl-4 pr-2 [--print-head:calc(32px+.75rem)] pointer-coarse:[--print-head:calc(44px+.75rem)]"><h2 className="min-w-0 flex-1 font-serif text-lg font-medium">{title(f)}</h2></div>} box='h-[calc(var(--app-h)-1rem)] max-w-[calc(var(--app-w)-1rem)] gap-0 p-0 sm:max-w-[min(1280px,calc(var(--app-w)-1rem))]'><FrameBody>{f.body}</FrameBody></DialogFrame>
}

/** A window's frame by the name its place in the code gives it. */
export const FRAMES = {
  card: (f) => <CardFrame {...f} />,
  search,
  settings,
  quickAdd: (f) => <QuickFrame {...f} />,
  assistant,
  history: sheet((f) => f.t('History'), 'w-[26rem]'),
  review: sheet((f) => f.t('Review'), 'w-96'),
  print: wide((f) => f.t('Print or picture')),
  look: wide((f) => f.t('Chart style')),
  overview: dialog((f) => f.t('Family overview'), 'h-[calc(var(--app-h)-32px)] max-w-3xl sm:max-w-3xl'),
  importFile: dialog((f) => f.t('Add people from a file'), cn('h-[267px] max-h-[calc(var(--app-h)-64px)] gap-3', WIDE(1000))),
  text: dialog((f) => f.t('The chart as text_view'), cn('h-[calc(var(--app-h)-64px)] gap-3', WIDE(1200))),
  photo: (f) => (
    <DialogFrame title={f.t('photo')} close={f.close} box={cn('h-[min(500px,calc(var(--app-h)-32px))] gap-0 overflow-hidden p-0', WIDE(1120))}>
      <FrameBody>{f.body}</FrameBody>
    </DialogFrame>
  ),
  story: dialog((f) => f.t(f.props.story ? 'Edit the story' : 'Add a story'), 'h-[606px] pointer-coarse:h-[680px] pointer-coarse:max-sm:h-[787px] max-h-[calc(var(--app-h)-32px)] max-w-lg'),
  storyFact: dialog((f) => f.t('A fact from a story'), 'h-[360px] max-h-[calc(var(--app-h)-32px)] max-w-md'),
  merge: dialog((f) => f.t('Merge the cards'), 'h-[min(932px,calc(var(--app-h)-32px))] max-w-xl'),
  tie: dialog((f) => f.t(f.props.tie ? 'Relationship' : 'Add relationship'), 'h-[min(755px,calc(var(--app-h)-32px))] max-w-lg p-4 sm:max-w-lg'),
  suggest: dialog((f) => `${f.t('Suggest a correction')}: ${personName(f.props.person as Person)}`, 'h-[420px] max-h-[calc(var(--app-h)-32px)] max-w-lg'),
  fan: dialog((f) => f.t('Ancestor fan'), 'h-[calc(var(--app-h)-32px)] max-w-[min(860px,calc(var(--app-w)-16px))] sm:max-w-[min(860px,calc(var(--app-w)-32px))]'),
  // The map is not a window over the chart but the chart's other face: its paper, and the mark on it.
  map: (f) => <div className="canvas flex cursor-default items-center justify-center">{f.failed && f.body}</div>,
} satisfies Record<string, WindowFrame>
