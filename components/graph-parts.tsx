'use client'
import { memo, useEffect, useState, type RefObject } from 'react'
import { Plus } from 'lucide-react'
import { ActionButton } from './ui/action-button'
import { junction, type Wave } from '@/lib/graph/lineage-flow'
import { CARD_W, type EdgePos, type Layout } from '@/lib/graph/layout'
import type { TiePos } from '@/lib/graph/ties'
import { tieDirectionWords } from '@/lib/genogram-ties'
import { tieWords } from './tie-controls'
import type { QuickType } from '@/lib/client'
import { CIVIL_DASH, endMarks, LINE_DASH } from '@/lib/legend-symbols'
import { scaleDash, type FaceKind, type ResolvedChartStyle } from '@/lib/graph/edge-paths'
import { ChartPortrait, Portrait } from './portrait'
import { colorOf, markerYears, MARKS_ON_CARD, type MarkerKind } from '@/lib/genogram'
import { MarkerIcon } from './genogram-icons'
import type { Sample } from '@/lib/marker-hover'
import { markerWords } from './use-marker-kinds'
import { cn } from '@/lib/utils'
import { translate } from '@/lib/i18n'
import type { DateStyle } from '@/lib/dates-format'
import { lifeParts, yearLabel, personName, unionEnd, type Lang, type Person } from '@/lib/types'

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

export const Lines = memo(function Lines({ families, unions, active, hotPairs, lightMode, selIds, hoverIds, wave, chart }: { families: [string, EdgePos[]][]; unions: UnionItem[]; active: Set<string> | null; hotPairs: Set<string>; lightMode: LightMode; selIds: Set<string>; hoverIds: string[]; wave: Wave | null; /** The line style: dashes stretch with a thicker line; at the default width the stylesheet's dashes stand. */ chart?: ResolvedChartStyle }) {
  const dash = (d: readonly number[] | undefined) => (chart && chart.k !== 1 && d ? { strokeDasharray: scaleDash(d, chart)!.join(' ') } : undefined)
  /** A line is lit when both ends are in the highlighted set; a path is lit pair by pair. */
  const hotEdge = (e: EdgePos) =>
    lightMode === 'pairs' ? e.parentIds.some((p) => hotPairs.has(pairKey(p, e.childId)))
      : lightMode === 'both-ends' && !!active && active.has(e.childId) && e.parentIds.some((p) => active.has(p))
  // Keep just the outgoing wave, frozen at its current dash offset while it fades.
  const [current, setCurrent] = useState(wave)
  const [outgoing, setOutgoing] = useState<Wave | null>(null)
  if (current !== wave) {
    setCurrent(wave)
    setOutgoing(current?.source === wave?.source ? null : current)
  }
  useEffect(() => {
    if (!outgoing) return
    const timer = setTimeout(() => setOutgoing(null), 150)
    return () => clearTimeout(timer)
  }, [outgoing])
  const flow = (id: string, kind: string) => [outgoing, wave].flatMap(w => w?.strokes.get(id)?.map((s, i) => (
    <path key={w.source + ':' + id + ':' + i} d={s.path} pathLength={1} className={cn('flow', kind, s.reverse && 'rev', w === outgoing && 'leaving')}
      style={{ '--wd': s.delay + 'ms', animationDuration: s.duration + 'ms' } as React.CSSProperties} />
  )) ?? [])
  return (
    <>
      {/* Each family is drawn over a paper-coloured halo, so crossings read as one line passing over another. */}
      {families.map(([key, edges]) => (
        <g key={key}>
          <path d={edges.map((e) => e.path).join('')} className="line-halo" />
          {edges.map((e) => <path key={e.id} d={e.path} style={dash(LINE_DASH[e.style])} className={cn('line', e.style !== 'solid' && e.style, !wave && hotEdge(e) && 'hot', selIds.has(e.id) && 'selected', hoverIds.includes(e.id) && 'hover')} />)}
          {edges.flatMap(e => flow(e.id, 'line-flow'))}
        </g>
      ))}
      {unions.map((u) => {
        const hot = hotPairs.has(pairKey(u.union.aId, u.union.bId)) || (!!active && active.has(u.union.aId) && active.has(u.union.bId))
        return (
          <g key={u.id}>
            <path d={u.path} style={dash(u.union.certainty === 'assumed' ? LINE_DASH.assumed : u.union.kind === 'civil' ? CIVIL_DASH : undefined)} className={cn('union', chart?.doubleOffset && 'double', u.union.kind === 'civil' && 'civil', u.union.certainty === 'assumed' && 'assumed', !wave && hot && 'hot', selIds.has(u.id) && 'selected', hoverIds.includes(u.id) && 'hover')} />
            {flow(u.id, 'union-flow')}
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

// Short labels belong to the chart only. Other views keep the archive's date style.
const dateLabels: Record<Lang, [string, string, string]> = {
  ru: ['р.', 'ум.', 'ок.'], en: ['b.', 'd.', 'c.'], es: ['n.', 'f.', 'ca.'],
  ca: ['n.', 'm.', 'ca.'], 'pt-BR': ['n.', 'f.', 'c.'], fr: ['°', '†', 'v.'],
  de: ['geb.', 'gest.', 'ca.'], it: ['n.', 'm.', 'ca.'], uk: ['нар.', 'пом.', 'бл.'],
  pl: ['ur.', 'zm.', 'ok.'], gu: ['b.', 'd.', 'c.'], 'gu-Latn': ['b.', 'd.', 'c.'], xx: ['b.', 'd.', 'c.'],
}

export function lifeLine(p: Person, dates: DateStyle) {
  const [born, died, circa] = dateLabels[dates.lang]
  const [birth, death] = lifeParts(p, '', '', dates)
  const label = (text: string) => text.replace(/^~/, circa + ' ')
  const pair = (a: string, b: string) => a && b ? a + '–' + b : a ? born + ' ' + a : b ? died + ' ' + b : ''
  const year = (date: string, fallback: number | null) => label(yearLabel(date || (fallback ? String(fallback) : '')))
  const shown = pair(year(p.birthDate, p.birthYear), p.living ? '' : year(p.deathDate, p.deathYear))
  const a = label(birth?.text ?? ''), b = label(death?.text ?? '')
  const full = pair(a, b)
  return { shown, full, split: a && b && full.length > 15 && full !== shown ? `${born} ${a}\n${died} ${b}` : undefined }
}

/** A card far away is its colour alone, nearer it is the face, and near enough to read it is all there. */
export type CardDetail = 0 | 1 | 2
export const CARD_DOT = 0 as const, CARD_FACE = 1 as const, CARD_FULL = 2 as const
/** The middle of the portrait, from the top of its card (.pcard .ava). */
const FACE_Y = 34

export const PersonCard = memo(function PersonCard({ p, left, top, wait, className, selected, label, mine, folded, canEdit, rootsBelow, lang, dates, acts, marks, detail = CARD_FULL, lbl = 1, mk = 1, face = 1, photo = true, faces, still = false }: { p: Person; left: number; top: number; /** Milliseconds from the start of the wave: when this card's glow starts. */ wait?: number; className: string; selected: boolean; label?: string; mine?: string; folded?: number; canEdit: boolean; rootsBelow: boolean; lang: Lang; /** How dates are written on the card. */ dates: DateStyle; acts: Acts; /** Genogram markers to draw around the portrait. */ marks?: MarkerKind[]; /** How much of the card is drawn, by the zoom. */ detail?: CardDetail; /** How large its words and its badge are, to stay readable zoomed out. */ lbl?: number; mk?: number; /** How much its face grows, seen from afar. */ face?: number; /** Off: a drawn portrait instead of the photo. */ photo?: boolean; /** The portrait of someone without a photo. */ faces?: FaceKind; /** A picture of a card (components/look-preview.tsx): its photo is its own, not the one the chart's keeper moves about. */ still?: boolean }) {
  const t = (key: string) => translate(lang, key)
  const life = p.hidden ? null : lifeLine(p, dates)
  const overview = detail < CARD_FULL
  const markNames = marks?.map((k) => markName(k, lang)) ?? []
  const open = () => acts.current.open(p.id)
  // The plus buttons exist only on the card in use: on every card they would be most of the page.
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  // Once its words have been drawn they stay, only out of sight from afar: coming back to them then draws nothing anew.
  const [worded, setWorded] = useState(!overview)
  if (!overview && !worded) setWorded(true)
  return (
    <div
      data-person={p.id}
      data-wave={wait ? '' : undefined}
      className={overview ? `${className} afar` : className}
      style={{ left, top, '--lbl': lbl, '--mk': mk, '--face': face, ...(wait !== undefined && { '--wd': wait + 'ms' }) } as React.CSSProperties}
      onClick={open}
      onPointerEnter={(e) => { if (e.pointerType !== 'touch') { setHovered(true); acts.current.hover(p.id) } }}
      onPointerLeave={(e) => { if (e.pointerType !== 'touch') { setHovered(false); acts.current.hover(null) } }}
      onFocus={(e) => {
        setFocused(true)
        // Tabbing walks along the chart, bringing the next people into view.
        if (e.target.matches('.card-main:focus-visible')) acts.current.center(p.id)
      }}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false) }}
    >
      <div className="card-main" onPointerDown={canEdit && !p.hidden ? (e) => {
        if (e.pointerType !== 'mouse') acts.current.move(e, p.id)
      } : undefined} role="button" tabIndex={0} aria-label={p.hidden ? t('Living relative') : [personName(p), life?.full, label, mine, ...markNames].filter(Boolean).join(', ')} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open() } }}>
      <div className={cn('ava', canEdit && !p.hidden && 'link-start')} onPointerDown={canEdit && !p.hidden ? (e) => { if (e.pointerType === 'mouse') acts.current.drag(e, p.id) } : undefined}>{still ? <Portrait person={p} photo={photo} faces={faces} /> : detail > CARD_DOT && <ChartPortrait person={p} photo={photo} faces={faces} far={overview} x={left + CARD_W / 2} y={top + FACE_Y} />}</div>
      {/* Opaque, so a line coming from below stops at the text however tall it wraps. */}
      {worded && <div className={cn('cap', canEdit && 'movable')} onPointerDown={canEdit ? (e) => { if (e.pointerType === 'mouse') acts.current.move(e, p.id) } : undefined}>
        <div className="nm" title={p.hidden ? undefined : personName(p) || undefined}>{p.hidden ? t('Living relative') : personName(p) || t('Untitled')}</div>
        {life?.full && <div className="yr" data-full={life.full !== life.shown ? life.full : undefined} data-split={life.split}><span>{life.shown}</span></div>}
      </div>}
      {worded && label && <div className="rel kin" title={label}>{label}</div>}
      {worded && mine && <div className="rel me" title={mine}>{mine}</div>}
      </div>
      {/* Beside the card's own button, not inside it: one control never sits in another. */}
      {worded && marks && marks.length > 0 && !p.hidden && <CardMarks person={p} marks={marks} lang={lang} dates={dates} acts={acts} />}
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
export const UnionEndMarks = memo(function UnionEndMarks({ unions, canEdit, acts, scale = 1 }: { unions: UnionItem[]; canEdit: boolean; acts: Acts; /** The slashes grow with a thicker line. */ scale?: number }) {
  return unions.map((u) => {
    const end = unionEnd(u.union)
    if (end !== 'divorced' && end !== 'separated') return null
    const d = endMarks(...u.endAt, end === 'separated' ? 1 : 2, scale)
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

export const FamilyDots = memo(function FamilyDots({ wave, unions, active, canEdit, acts, drop, dotR = 5 }: { wave?: Wave | null; unions: UnionItem[]; active: Set<string> | null; canEdit: boolean; acts: Acts; drop: string | null; /** The dot's radius, from the line width (lib/graph/edge-paths.ts). */ dotR?: number }) {
  return unions.map((u) => {
    const hot = !!active && active.has(u.union.aId) && active.has(u.union.bId)
    return (
      <g key={u.id} data-union={u.union.id} className={cn('dot-group link-start', canEdit && 'can-add', drop === u.union.id && 'drop-target')} onPointerDown={(e) => acts.current.startDot(e, u)} onClick={canEdit ? (e) => { e.stopPropagation(); acts.current.addChild(u) } : undefined} onMouseEnter={(ev) => acts.current.tipDot(ev)} onMouseLeave={() => acts.current.hideTip()}>
        <circle cx={u.x} cy={u.y} r={13} className="dot-hit" />
        {u.hasChildren && dotR > 0 && <circle cx={u.x} cy={u.y} r={+dotR.toFixed(2)} style={{ '--wd': (wave?.arrival.get(junction(u.id)) ?? 0) + 'ms' } as React.CSSProperties} className={cn('dot', u.union.kind === 'civil' && 'open', hot && 'hot')} />}
        {canEdit && <path d={`M${u.x - 4} ${u.y}H${u.x + 4}M${u.x} ${u.y - 4}V${u.y + 4}`} className="dot-plus" />}
      </g>
    )
  })
})

/** A plus on every side, placed where the relative will stand. A click on the portrait opens the editor. */
function CardTools({ id, rootsBelow, lang, acts }: { id: string; rootsBelow: boolean; lang: Lang; acts: Acts }) {
  const stop = (e: React.SyntheticEvent) => e.stopPropagation()
  const add = (type: QuickType, label: string, side: string, key = side) => (
    <ActionButton action="add" variant="bare" withIcon={false} key={key} className={`tool add ${side}`} title={`${translate(lang, label)}. ${translate(lang, 'Drag to a person to link')}`} aria-label={translate(lang, label)} data-warm="add" onPointerDown={(e) => acts.current.drag(e, id)} onClick={() => acts.current.add(type, id)}><Plus strokeWidth={2.5} /></ActionButton>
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

