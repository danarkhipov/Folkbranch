'use client'
import { Fragment, memo, useState, type RefObject } from 'react'
import { Plus } from 'lucide-react'
import { type EdgePos, type Layout } from '@/lib/graph/layout'
import type { TiePos } from '@/lib/graph/ties'
import { tieDirectionWords } from '@/lib/genogram-ties'
import { tieWords } from './tie-controls'
import { avatarUrl, type QuickType } from '@/lib/client'
import { endMarks } from '@/lib/legend-symbols'
import { drawnAvatar } from '@/lib/avatar'
import { colorOf, markerYears, MARKS_ON_CARD, type MarkerKind } from '@/lib/genogram'
import { MarkerIcon } from './genogram-icons'
import type { Sample } from '@/lib/marker-hover'
import { markerWords } from './use-marker-kinds'
import { cn } from '@/lib/utils'
import { translate } from '@/lib/i18n'
import { DASH_NB, type DateStyle } from '@/lib/dates-format'
import { lifeParts, lifeYears, personName, unionEnd, type Lang, type Person } from '@/lib/types'

export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)

export type LightMode = 'pairs' | 'both-ends' | 'none'

type UnionItem = Layout['unions'][number]

export interface ChartActions {
  open: (id: string) => void
  center: (id: string) => void
  hover: (id: string | null) => void
  drag: (e: React.PointerEvent, id: string) => void
  move: (e: React.PointerEvent, id: string) => void
  unfold: (id: string) => void
  add: (type: QuickType, id: string) => void
  enterLine: (familyKey: string | null, ids: string[]) => void
  leaveLine: () => void
  tipEdge: (ev: React.MouseEvent, e: EdgePos) => void
  tipUnion: (ev: React.MouseEvent, u: UnionItem) => void
  enterTie: (tie: TiePos) => void
  leaveTie: () => void
  tipTie: (ev: React.MouseEvent | React.KeyboardEvent, tie: TiePos, pin?: boolean) => void
  openTieStub: (id: string) => void
  tipDot: (ev: React.MouseEvent) => void
  hideTip: () => void
  /** A marker badge was pointed at, focused, tapped or opened from the keyboard: its list grows out of it. */
  openMarks: (pill: HTMLElement, lines: MarkTipLine[], mode: MarkerListMode, personId: string, name: string, focusRow?: 'first' | 'last', pointerType?: string, sample?: Sample) => void
  /** The mouse left a badge, at this point: onto its list or away. */
  leavePill: (x: number, y: number, pointerType: string, t?: number) => void
  /** The focus left a badge (for `to`): a list the focus opened goes with it. */
  leaveMarks: (pill: HTMLElement, to: HTMLElement | null) => void
  pick: (ev: React.MouseEvent<SVGPathElement> | React.KeyboardEvent<SVGPathElement>, kind: 'edge' | 'union' | 'tie', ids: string[], ax: number, ay: number) => void
  startDot: (e: React.PointerEvent, u: UnionItem) => void
  addChild: (u: UnionItem) => void
}

type Acts = RefObject<ChartActions>

/** How a badge's list was opened (components/marker-list.tsx): by the mouse, the keyboard's focus, or a tap or Enter that keeps it. */
export type MarkerListMode = 'hover' | 'focus' | 'pinned'

export type Wave = { depth: Map<string, number>; pairs: Map<string, { d: number; up: boolean }> }
/** How long each step of the glow waits for the one before it. */
/** One generation's line is drawn in this long, and the next starts where it ends: the glow runs down like roots. */
export const WAVE_STEP = 260
const waitFor = (d: number) => `${Math.max(0, Math.min(d, 10) - 1) * WAVE_STEP}ms`

export const Lines = memo(function Lines({ families, unions, active, hotPairs, lightMode, selIds, hoverIds, wave }: { families: [string, EdgePos[]][]; unions: UnionItem[]; active: Set<string> | null; hotPairs: Set<string>; lightMode: LightMode; selIds: Set<string>; hoverIds: string[]; wave: Wave | null }) {
  /** A line is lit when both ends are in the highlighted set; a path is lit pair by pair. */
  const hotEdge = (e: EdgePos) =>
    lightMode === 'pairs' ? e.parentIds.some((p) => hotPairs.has(pairKey(p, e.childId)))
      : lightMode === 'both-ends' && !!active && active.has(e.childId) && e.parentIds.some((p) => active.has(p))
  /** The stretch of a line the glow is running along, drawn over it from one end. */
  const flow = (e: EdgePos) => {
    if (!wave) return null
    const hit = e.parentIds.map((p) => wave.pairs.get(pairKey(p, e.childId))).find((x) => x)
    return hit ? <path key={`f${e.id}`} d={e.path} pathLength={1} className={cn('flow', 'line-flow', hit.up && 'rev')} style={{ '--wd': waitFor(hit.d) } as React.CSSProperties} /> : null
  }
  return (
    <>
      {/* Each family is drawn over a paper-coloured halo, so crossings read as one line passing over another. */}
      {families.map(([key, edges]) => (
        <g key={key}>
          <path d={edges.map((e) => e.path).join('')} className="line-halo" />
          {edges.map((e) => <path key={e.id} d={e.path} className={cn('line', e.style !== 'solid' && e.style, !wave && hotEdge(e) && 'hot', selIds.has(e.id) && 'selected', hoverIds.includes(e.id) && 'hover')} />)}
          {edges.map(flow)}
        </g>
      ))}
      {unions.map((u) => {
        const hot = hotPairs.has(pairKey(u.union.aId, u.union.bId)) || (!!active && active.has(u.union.aId) && active.has(u.union.bId))
        const lit = wave?.pairs.get(pairKey(u.union.aId, u.union.bId))
        return (
          <g key={u.id}>
            <path d={u.path} className={cn('union', u.union.kind === 'civil' && 'civil', u.union.certainty === 'assumed' && 'assumed', !wave && hot && 'hot', selIds.has(u.id) && 'selected', hoverIds.includes(u.id) && 'hover')} />
            {lit && <path d={u.path} pathLength={1} className="flow union-flow" style={{ '--wd': waitFor(lit.d) } as React.CSSProperties} />}
          </g>
        )
      })}
    </>
  )
})

const TieLine = memo(function TieLine({ pos, lit, picked, initials }: { pos: TiePos; lit: boolean; picked: boolean; initials?: string }) {
  return (
    <g className={cn('tie', `c-${pos.kind.color}`, lit && 'is-lit', picked && 'is-sel')} data-tie-line={pos.id}>
      <path d={pos.d} className="line-halo" />
      {pos.strokes.map(({ d, dash, width }, i) => <path key={i} d={d} className="tie-stroke" strokeWidth={width} strokeDasharray={dash?.join(' ')} />)}
      {pos.fills.map((d, i) => <path key={i} d={d} className="tie-fill" />)}
      {pos.stub && <g transform={`translate(${pos.stub.at.x} ${pos.stub.at.y})`} className="tie-chip">
        <circle r={12} /><text textAnchor="middle" dy=".35em">{initials}</text>
      </g>}
    </g>
  )
})

export const TieLines = memo(function TieLines({ ties, hotPairs, hoverId, selected, people }: {
  ties: TiePos[]; hotPairs: ReadonlySet<string>; hoverId: string | null; selected: string | null; people: ReadonlyMap<string, Person>
}) {
  return ties.map((pos) => {
    const { tie, stub } = pos
    const p = stub && people.get(stub.missing)
    const initials = p && !p.hidden ? [p.givenName, p.surname].map((part) => [...part.trim()][0] ?? '').join('').toLocaleUpperCase() : ''
    return <TieLine key={pos.id} pos={pos} initials={initials || '…'} picked={pos.id === selected} lit={pos.id === selected || tie.aId === hoverId || tie.bId === hoverId || hotPairs.has(pairKey(tie.aId, tie.bId))} />
  })
})

export function tieTitle({ tie, kind, stub }: TiePos, people: ReadonlyMap<string, Person>, t: (key: string) => string) {
  const name = (id: string) => { const p = people.get(id); return p?.hidden ? t('Living relative') : (p && personName(p)) || t('Untitled') }
  if (stub) return t('{name} — not on this chart').replace('{name}', () => name(stub.missing))
  const label = tieWords(t).label(kind)
  return `${name(tie.aId)} ${tieDirectionWords(tie, tie.aId)} ${name(tie.bId)} · ${label}`
}

/** The life line, each date unbreakable, the pair breaking only after the dash. */
const lifeLine = (parts: { text: string; whole: boolean }[]) => parts.map((x, i) => <Fragment key={i}>{i > 0 && DASH_NB}{x.whole ? <span className="d">{x.text}</span> : x.text}</Fragment>)

export const PersonCard = memo(function PersonCard({ p, left, top, wait, className, selected, label, mine, folded, canEdit, rootsBelow, lang, dates, acts, marks, overview = false, photo = true }: { p: Person; left: number; top: number; /** Steps from the person under the cursor: when this card's glow starts. */ wait?: number; className: string; selected: boolean; label?: string; mine?: string; folded?: number; canEdit: boolean; rootsBelow: boolean; lang: Lang; /** How dates are written on the card. */ dates: DateStyle; acts: Acts; /** Genogram markers to draw around the portrait. */ marks?: MarkerKind[]; overview?: boolean; /** Off: a drawn portrait instead of the photo. */ photo?: boolean }) {
  const t = (key: string) => translate(lang, key)
  const markNames = marks?.map((k) => markName(k, lang)) ?? []
  const open = () => acts.current.open(p.id)
  // The plus buttons exist only on the card in use: on every card they would be most of the page.
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  return (
    <div
      data-person={p.id}
      className={className}
      style={wait === undefined ? { left, top } : { left, top, '--wd': waitFor(wait + 1) } as React.CSSProperties}
      onClick={open}
      onMouseEnter={() => acts.current.hover(p.id)}
      onMouseLeave={() => acts.current.hover(null)}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={(e) => {
        setFocused(true)
        // Tabbing walks along the chart, bringing the next people into view.
        if (e.target.matches('.card-main:focus-visible')) acts.current.center(p.id)
      }}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false) }}
    >
      <div className="card-main" role="button" tabIndex={0} aria-label={p.hidden ? t('Living relative') : [personName(p), lifeYears(p, '?', undefined, dates), label, mine, ...markNames].filter(Boolean).join(', ')} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open() } }}>
      <div className={cn('ava', canEdit && !p.hidden && 'link-start')} onPointerDown={canEdit && !p.hidden ? (e) => acts.current.drag(e, p.id) : undefined}>{!overview && <img src={photo ? avatarUrl(p) : drawnAvatar(p)} alt="" loading="lazy" decoding="async" draggable={false} />}</div>
      {/* Opaque, so a line coming from below stops at the text however tall it wraps. */}
      {!overview && <div className={cn('cap', canEdit && 'movable')} onPointerDown={canEdit ? (e) => acts.current.move(e, p.id) : undefined}>
        <div className="nm" title={p.hidden ? undefined : personName(p) || undefined}>{p.hidden ? t('Living relative') : personName(p) || t('Untitled')}</div>
        {!p.hidden && <div className="yr">{lifeLine(lifeParts(p, '?', undefined, dates))}</div>}
        {label && <div className="rel kin" title={label}>{label}</div>}
        {mine && <div className="rel me" title={mine}>{mine}</div>}
      </div>}
      </div>
      {/* Beside the card's own button, not inside it: one control never sits in another. */}
      {!overview && marks && marks.length > 0 && !p.hidden && <CardMarks person={p} marks={marks} lang={lang} dates={dates} acts={acts} />}
      {folded !== undefined && <button className="folded" onClick={(e) => { e.stopPropagation(); acts.current.unfold(p.id) }}>{t('Show descendants')}: {folded}</button>}
      {canEdit && !p.hidden && (hovered || focused || selected) && <CardTools id={p.id} rootsBelow={rootsBelow} lang={lang} acts={acts} />}
    </div>
  )
})

/** A marker's name, description and category in the language of the chart. */
const wordsIn = (lang: Lang) => markerWords((phrase) => translate(lang, phrase))
const markName = (k: MarkerKind, lang: Lang) => wordsIn(lang).label(k)

/** One marker kind on one card, in words: what it is, its category, and each marker's years and note. */
export interface MarkTipLine { id: string; label: string; category: string; description: string; color: MarkerKind['color']; icon: string; items: { years: string; note: string }[] }

/**
 * What a badge says. Only from what this page was sent: a reader's graph comes without the markers they may not see,
 * so neither the tip nor its spoken label can name one.
 */
export function markTip(p: Person, kinds: MarkerKind[], lang: Lang, dates?: DateStyle): MarkTipLine[] {
  const words = wordsIn(lang)
  return kinds.map((k) => ({
    id: k.id, label: words.label(k), color: k.color, icon: k.icon, category: words.category(k.category), description: words.description(k),
    items: (p.markers ?? []).filter((m) => m.kind === k.id).map((m) => ({ years: markerYears(m, dates), note: m.note ?? '' })).filter((x) => x.years || x.note),
  }))
}

/** The tip as one sentence, for a screen reader. */
export const markSpoken = (lines: MarkTipLine[]) => lines.map((l) => [l.label, l.category, ...l.items.map((x) => [x.years, x.note].filter(Boolean).join(': '))].filter(Boolean).join(', ')).join('; ')

/**
 * A card's genogram markers on the chart: one badge at the portrait's right shoulder, holding up to three of them in
 * the card's own order and, when there are more, how many there are. One place to point at or tap, clear of the lines
 * and the plus buttons, however many markers a person has. It takes no room in the layout. Pointing at it, focusing it
 * or tapping it grows it, in place, into the list of what each marker means (components/marker-list.tsx).
 */
function CardMarks({ person, marks, lang, dates, acts }: { person: Person; marks: MarkerKind[]; lang: Lang; dates: DateStyle; acts: Acts }) {
  const lines = markTip(person, marks, lang, dates)
  const show = (el: HTMLElement, mode: MarkerListMode, focusRow?: 'first' | 'last', pointerType?: string, sample?: Sample) => acts.current.openMarks(el, lines, mode, person.id, personName(person) || translate(lang, 'Untitled'), focusRow, pointerType, sample)
  // The mouse is the state machine's business (lib/marker-hover.ts): it waits a moment before opening and sees to closing.
  const hover = (e: React.PointerEvent<HTMLElement>) => { if (e.pointerType !== 'touch') show(e.currentTarget, 'hover', undefined, e.pointerType, { x: e.clientX, y: e.clientY, t: e.timeStamp }) }
  return (
    <div className="geno-marks">
      <button
        type="button"
        className={cn('geno-mark', marks.length === 1 && 'one')}
        data-kinds={marks.map((k) => k.id).join(' ')}
        aria-label={markSpoken(lines)}
        aria-haspopup="dialog"
        onPointerDown={(e) => e.stopPropagation()}
        onPointerEnter={hover}
        onPointerMove={hover}
        onPointerLeave={(e) => acts.current.leavePill(e.clientX, e.clientY, e.pointerType, e.timeStamp)}
        onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) show(e.currentTarget, 'focus') }}
        onBlur={(e) => acts.current.leaveMarks(e.currentTarget, e.relatedTarget as HTMLElement | null)}
        onClick={(e) => { e.stopPropagation(); show(e.currentTarget, 'pinned') }}
        onKeyDown={(e) => {
          const row = e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown' ? 'first' : e.key === 'ArrowUp' ? 'last' : null
          if (row) { e.preventDefault(); e.stopPropagation(); show(e.currentTarget, 'pinned', row) }
        }}
      >
        {marks.slice(0, MARKS_ON_CARD).map((k) => {
          const c = colorOf(k.color)
          return <span key={k.id} className="geno-dot" data-kind={k.id} style={{ background: c.bg, color: c.fg, borderColor: c.border }}><MarkerIcon name={k.icon} size={12} strokeWidth={2.25} aria-hidden /></span>
        })}
        {marks.length > MARKS_ON_CARD && <span className="geno-count">{marks.length}</span>}
      </button>
    </div>
  )
}

/** The end of a line under a caption that is shorter than its estimate. Below the cards, so a click on a name still reaches the card. */
export const HitTails = memo(function HitTails({ edges, acts }: { edges: EdgePos[]; acts: Acts }) {
  return (
    <>
      {edges.filter((e) => e.tail).map((e) => (
        <path
          key={`t${e.id}`}
          d={e.tail}
          className="line-hit"
          onMouseEnter={() => acts.current.enterLine(e.familyKey, [e.id])}
          onMouseMove={(ev) => acts.current.tipEdge(ev, e)}
          onMouseLeave={() => acts.current.leaveLine()}
          onClick={(ev) => acts.current.pick(ev, 'edge', [e.id], e.barAt[0], e.barAt[1] - 14)}
        />
      ))}
    </>
  )
})

/** Wide invisible strokes make thin and dashed lines easy to hit, even in the gaps. */
export const HitAreas = memo(function HitAreas({ layout, edges, unions, ties, groupHeads, acts, canEdit, people, lang }: { layout: Layout; edges: EdgePos[]; unions: UnionItem[]; ties: TiePos[]; groupHeads: EdgePos[]; acts: Acts; canEdit: boolean; people: ReadonlyMap<string, Person>; lang: Lang }) {
  const inLang = translate.bind(null, lang)
  const name = (id: string) => {
    const p = people.get(id)
    return p?.hidden ? translate(lang, 'Living relative') : (p && personName(p)) || translate(lang, 'Untitled')
  }
  const keyProps = (label: string, kind: 'edge' | 'union', id: string, x: number, y: number) => canEdit ? {
    role: 'button', tabIndex: 0, 'aria-label': `${translate(lang, 'Relationship')}: ${label}`,
    onKeyDown: (ev: React.KeyboardEvent<SVGPathElement>) => {
      if (ev.key !== 'Enter' && ev.key !== ' ') return
      ev.preventDefault()
      if (!ev.repeat) acts.current.pick(ev, kind, [id], x, y)
    },
  } : undefined
  return (
    <>
      {groupHeads.map((e) => {
        const ids = () => layout.edges.filter((x) => x.group === e.group).map((x) => x.id)
        return (
          <path
            key={`g${e.group}`}
            d={e.shared}
            className="line-hit"
            onMouseEnter={() => acts.current.enterLine(e.familyKey, ids())}
            onMouseMove={(ev) => acts.current.tipEdge(ev, e)}
            onMouseLeave={() => acts.current.leaveLine()}
            onClick={(ev) => acts.current.pick(ev, 'edge', ids(), e.groupAt[0], e.groupAt[1] - 14)}
          />
        )
      })}
      {edges.map((e) => (
        <path
          key={`o${e.id}`}
          d={e.own}
          data-edge-child={e.childId}
          className="line-hit"
          {...keyProps(`${e.parentIds.map(name).join(', ')} → ${name(e.childId)}`, 'edge', e.id, e.barAt[0], e.barAt[1] - 14)}
          onMouseEnter={() => acts.current.enterLine(e.familyKey, [e.id])}
          onMouseMove={(ev) => acts.current.tipEdge(ev, e)}
          onMouseLeave={() => acts.current.leaveLine()}
          onClick={(ev) => acts.current.pick(ev, 'edge', [e.id], e.barAt[0], e.barAt[1] - 14)}
        />
      ))}
      {unions.map((u) => (
        <path
          key={u.id}
          d={u.path}
          data-union-hit={u.id}
          {...keyProps(`${name(u.union.aId)} — ${name(u.union.bId)}`, 'union', u.id, u.x, u.y - 14)}
          onClick={(ev) => acts.current.pick(ev, 'union', [u.id], u.x, u.y - 14)}
          onMouseEnter={() => acts.current.enterLine(null, [u.id])}
          className="line-hit"
          onMouseMove={(ev) => acts.current.tipUnion(ev, u)}
          onMouseLeave={() => acts.current.leaveLine()}
        />
      ))}
      {ties.map((pos) => {
        const { stub, mid, id, d } = pos
        const activate = (ev: React.MouseEvent<SVGPathElement> | React.KeyboardEvent<SVGPathElement>) => {
          ev.stopPropagation()
          if (stub) acts.current.openTieStub(stub.missing)
          else if (canEdit) acts.current.pick(ev, 'tie', [id], mid.x, mid.y - 14)
          else acts.current.tipTie(ev, pos, true)
        }
        return (
          <g key={id} onMouseEnter={() => acts.current.enterTie(pos)} onMouseMove={(ev) => acts.current.tipTie(ev, pos)} onMouseLeave={() => acts.current.leaveTie()}>
            <path d={d} className="line-hit tie-hit" data-tie-hit={id} role="button" tabIndex={0}
              aria-label={tieTitle(pos, people, inLang)}
              onFocus={() => acts.current.enterTie(pos)} onBlur={() => acts.current.leaveTie()}
              onClick={activate} onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); if (!ev.repeat) activate(ev) } }} />
            {stub && <circle cx={stub.at.x} cy={stub.at.y} r={14} className="tie-chip-hit" onClick={(ev) => { ev.stopPropagation(); acts.current.openTieStub(stub.missing) }} />}
          </g>
        )
      })}
    </>
  )
})


/** Above the add-child dots: their larger touch targets must not intercept a tap on an end mark. */
export const UnionEndMarks = memo(function UnionEndMarks({ unions, canEdit, acts }: { unions: UnionItem[]; canEdit: boolean; acts: Acts }) {
  return unions.map((u) => {
    const end = unionEnd(u.union)
    if (end !== 'divorced' && end !== 'separated') return null
    const d = endMarks(...u.endAt, end === 'separated' ? 1 : 2)
    return (
      <g key={u.id} aria-hidden="true">
        <path d={d} className="union-end" data-union-end={u.union.id} data-end={end} />
        {canEdit && <path d={d} className="line-hit" style={{ strokeWidth: 6, strokeLinecap: 'round' }}
          onMouseEnter={() => acts.current.enterLine(null, [u.id])}
          onMouseMove={(ev) => acts.current.tipUnion(ev, u)}
          onMouseLeave={() => acts.current.leaveLine()}
          onClick={(ev) => acts.current.pick(ev, 'union', [u.id], u.x, u.y - 14)} />}
      </g>
    )
  })
})

export const FamilyDots = memo(function FamilyDots({ unions, active, canEdit, acts, drop }: { unions: UnionItem[]; active: Set<string> | null; canEdit: boolean; acts: Acts; drop: string | null }) {
  return unions.map((u) => {
    const hot = !!active && active.has(u.union.aId) && active.has(u.union.bId)
    return (
      <g key={u.id} data-union={u.union.id} className={cn('dot-group link-start', canEdit && 'can-add', drop === u.union.id && 'drop-target')} onPointerDown={(e) => acts.current.startDot(e, u)} onClick={canEdit ? (e) => { e.stopPropagation(); acts.current.addChild(u) } : undefined} onMouseEnter={(ev) => acts.current.tipDot(ev)} onMouseLeave={() => acts.current.hideTip()}>
        <circle cx={u.x} cy={u.y} r={13} className="dot-hit" />
        <circle cx={u.x} cy={u.y} r={5} className={cn('dot', u.union.kind === 'civil' && 'open', hot && 'hot')} />
        {canEdit && <path d={`M${u.x - 4} ${u.y}H${u.x + 4}M${u.x} ${u.y - 4}V${u.y + 4}`} className="dot-plus" />}
      </g>
    )
  })
})

/** A plus on every side, placed where the relative will stand. A click on the portrait opens the editor. */
function CardTools({ id, rootsBelow, lang, acts }: { id: string; rootsBelow: boolean; lang: Lang; acts: Acts }) {
  const stop = (e: React.SyntheticEvent) => e.stopPropagation()
  const add = (type: QuickType, label: string, side: string, key = side) => (
    <button key={key} className={`tool add ${side}`} title={`${translate(lang, label)}. ${translate(lang, 'Drag to a person to link')}`} aria-label={translate(lang, label)} onPointerDown={(e) => acts.current.drag(e, id)} onClick={() => acts.current.add(type, id)}><Plus strokeWidth={2.5} /></button>
  )
  return (
    <div className="tools" onClick={stop} onPointerDown={stop} onMouseDown={stop} onDoubleClick={stop} onKeyDown={stop}>
      {add('parent', 'Add parent', rootsBelow ? 'bottom' : 'top')}
      {add('spouse', 'Add spouse', 'left')}
      {add('spouse', 'Add spouse', 'right')}
      {add('child', 'Add child', rootsBelow ? 'top' : 'bottom')}
    </div>
  )
}

