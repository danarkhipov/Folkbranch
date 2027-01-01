'use client'
// What takes the pointer on the chart, and what stands on its lines: hit areas, the marks where a marriage ended and the
// dots of a family. Split from graph-parts.tsx.
import { memo, useEffect, useState, type ReactElement } from 'react'
import { junction, type Wave } from '@/lib/graph/lineage-flow'
import { type EdgePos, type Layout } from '@/lib/graph/layout'
import type { TiePos } from '@/lib/graph/ties'
import { endMarks } from '@/lib/legend-symbols'
import { translate } from '@/lib/i18n'
import { personName, unionEnd, type Lang, type Person } from '@/lib/types'
import { cn } from '@/lib/utils'
import type { RefObject } from 'react'
import { tieTitle, type ChartActions } from './graph-parts'
import type { ChartMotion } from './chart-view'

type UnionItem = Layout['unions'][number]
type Acts = RefObject<ChartActions>

// A deep zoom can reveal thousands of transparent paths. Add only the new
// ones in batches, retaining the focused path and the original stacking/tab order.
const BATCH = 40
function targets(items: ReactElement[], mounted: ReactElement[] = []) {
  if (items.length <= BATCH) return { items, visible: items, limit: BATCH, rank: [] as number[] }
  const keep = new Set(mounted.map((item) => item.key))
  let added = 0
  const rank = items.map((item) => keep.has(item.key) ? 0 : ++added)
  const visible = added <= BATCH ? items : items.filter((_, i) => rank[i] <= BATCH)
  return { items, visible, limit: BATCH, rank }
}

function Targets({ children, motion }: { children: ReactElement[]; motion: ChartMotion }) {
  const [stage, setStage] = useState(() => targets(children))
  if (stage.items !== children) setStage(targets(children, stage.visible))
  useEffect(() => {
    if (stage.visible === stage.items) return
    let frame = 0
    const wake = () => {
      if (frame || motion.moving()) return
      frame = requestAnimationFrame(() => {
        frame = 0
        if (motion.moving()) return
        const limit = stage.limit + BATCH
        const visible = stage.items.filter((_, i) => stage.rank[i] <= limit)
        setStage((s) => s === stage ? { ...s, visible: visible.length === s.items.length ? s.items : visible, limit } : s)
      })
    }
    wake()
    const stop = motion.onWake(wake)
    return () => { cancelAnimationFrame(frame); stop() }
  }, [stage, motion])
  return stage.visible
}

/** The end of a line under a caption that is shorter than its estimate. Below the cards, so a click on a name still reaches the card. */
export const HitTails = memo(function HitTails({ edges, acts, motion }: { edges: EdgePos[]; acts: Acts; motion: ChartMotion }) {
  return (
    <Targets motion={motion}>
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
    </Targets>
  )
})

/** Wide invisible strokes make thin and dashed lines easy to hit, even in the gaps. */
export const HitAreas = memo(function HitAreas({ layout, edges, unions, ties, groupHeads, acts, motion, canEdit, people, lang }: { layout: Layout; edges: EdgePos[]; unions: UnionItem[]; ties: TiePos[]; groupHeads: EdgePos[]; acts: Acts; motion: ChartMotion; canEdit: boolean; people: ReadonlyMap<string, Person>; lang: Lang }) {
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
      <Targets motion={motion}>{groupHeads.map((e) => {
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
      })}</Targets>
      <Targets motion={motion}>{edges.map((e) => (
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
      ))}</Targets>
      <Targets motion={motion}>{unions.map((u) => (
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
      ))}</Targets>
      <Targets motion={motion}>{ties.map((pos) => {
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
      })}</Targets>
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

export const FamilyDots = memo(function FamilyDots({ wave, unions, active, canEdit, acts, drop, dotR = 5, motion }: { motion?: ChartMotion; wave?: Wave | null; unions: UnionItem[]; active: Set<string> | null; canEdit: boolean; acts: Acts; drop: string | null; /** The dot's radius, from the line width (lib/graph/edge-paths.ts). */ dotR?: number }) {
  const dots = unions.map((u) => {
    const hot = !!active && active.has(u.union.aId) && active.has(u.union.bId)
    return (
      <g key={u.id} data-union={u.union.id} className={cn('dot-group link-start', canEdit && 'can-add', drop === u.union.id && 'drop-target')} onPointerDown={(e) => acts.current.startDot(e, u)} onClick={canEdit ? (e) => { e.stopPropagation(); acts.current.addChild(u) } : undefined} onMouseEnter={(ev) => acts.current.tipDot(ev)} onMouseLeave={() => acts.current.hideTip()}>
        <circle cx={u.x} cy={u.y} r={13} className="dot-hit" />
        {u.hasChildren && dotR > 0 && <circle cx={u.x} cy={u.y} r={+dotR.toFixed(2)} style={{ '--wd': (wave?.arrival.get(junction(u.id)) ?? 0) + 'ms' } as React.CSSProperties} className={cn('dot', u.union.kind === 'civil' && 'open', hot && 'hot')} />}
        {canEdit && <path d={`M${u.x - 4} ${u.y}H${u.x + 4}M${u.x} ${u.y - 4}V${u.y + 4}`} className="dot-plus" />}
      </g>
    )
  })
  return motion ? <Targets motion={motion}>{dots}</Targets> : dots
})
