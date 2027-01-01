'use client'
// What one card of the chart is drawn with: its place, how it is lit and what stands under the name. Split from
// graph-canvas.tsx.
import type { RefObject } from 'react'
import type { AppCtx } from '@/lib/client'
import { CARD_W, type Layout } from '@/lib/graph/layout'
import { yourTerm, type Family } from '@/lib/kinship'
import { cn } from '@/lib/utils'
import type { Lang, Me, Person } from '@/lib/types'
import type { CardLook } from './chart-cards'
import type { useChartLight } from './chart-light'
import type { ChartScope } from './chart-scope'
import type { useChartLayers } from '@/lib/chart-layers'
import type { MarkerKind } from '@/lib/genogram'
import { PersonCard, type ChartActions } from './graph-parts'
import type { SoftLine } from '@/lib/graph/crossed-plates'
import type { TiePos } from '@/lib/graph/ties'

type Light = ReturnType<typeof useChartLight>
type TieLine = TiePos['tie']

export function cardRenderer({ byId, layout, kin, hoverKin, litEnds, active, litTie, fromMe, pathIds, focusId, family, childNote, moving, wave, me, draft, changed, scope, app, acts, marks, layers, lang, crossed }: {
  byId: Map<string, Person>; layout: Layout; kin: Light['kin']; hoverKin: Light['near']; litEnds: Set<string>; active: Light['active']; litTie: TieLine | null; fromMe: Light['fromMe']
  pathIds: string[] | null; focusId: string | null; family: Family; childNote: Light['childNote']; moving: { id: string; dx: number } | null; wave: Light['wave']; me: Me
  draft: { target?: string | null } | null | undefined; changed: ReadonlySet<string>; scope: ChartScope; app: AppCtx; acts: RefObject<ChartActions>
  marks: ReadonlyMap<string, MarkerKind[]>; layers: ReturnType<typeof useChartLayers>; lang: Lang
  /** Whose name a line runs behind, and what of it (lib/graph/crossed-plates.ts). */ crossed: ReadonlyMap<string, SoftLine[]>
}) {
  return function card(id: string, look: CardLook) {

  const p = byId.get(id)
  const c = layout.cards.get(id)
  if (!p || !c) return null
  const k = kin?.get(p.id)
  const tieEnd = litEnds.has(p.id)
  const isActive = active?.has(p.id) || tieEnd
  const mine = fromMe?.get(p.id)
  const near = hoverKin?.get(p.id)
  const reference = focusId ?? scope.rootId
  const label = k && !pathIds ? k.label + (reference && family.children.get(reference)?.includes(p.id) ? childNote(reference, p.id) : '') : near
  return (
    <PersonCard
      key={p.id}
      p={p}
      left={c.x - CARD_W / 2 + (moving?.id === p.id ? moving.dx : 0)}
      top={c.y}
      wait={wave?.arrival.get(p.id)}
      selected={p.id === focusId}
      className={cn('pcard', `sex-${p.sex}`, !p.living && 'dead', p.certainty === 'assumed' && 'assumed', p.hidden && 'hidden-p', p.id === focusId && 'focus', p.id === me.personId && 'isme', (active || litTie) && !isActive && 'dim', tieEnd && 'tie-end-lit', draft?.target === p.id && 'drop-target', moving?.id === p.id && 'moving', changed.has(p.id) && 'just-changed', crossed.has(p.id) && 'crossed')}
      folded={scope.folded.get(p.id)}
      label={label}
      mine={!label && mine ? yourTerm(mine.label, p.sex, lang) : undefined}
      canEdit={app.canEdit}
      rootsBelow={app.rootsBelow}
      lang={lang}
      dates={app.dates}
      acts={acts}
      marks={marks.get(p.id)}
      detail={look.detail}
      lbl={look.lbl}
      mk={look.mk}
      face={look.face}
      photo={layers.photos}
      faces={layout.style.faces}
      behind={crossed.get(p.id)}
    />
  )
  }
}
