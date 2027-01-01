'use client'
// The chart's menu at the point of a right click or a long press: what to do with that person, or with the chart. The
// kit's Menu, anchored at the point (non-modal, so the chart keeps its wheel and drag). Split from graph-canvas.tsx.
import { Baby, FileUp, FlipVertical2, Heart, UserPlus, UserRound, Users } from 'lucide-react'
import { may } from '@/lib/access/policy'
import { appHeight, appWidth, inApp } from '@/lib/app-box'
import type { Layout } from '@/lib/graph/layout'
import { useApp, type QuickType } from '@/lib/client'
import { personName } from '@/lib/types'
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from '@/components/ui/menu'

export interface CanvasPoint { x: number; y: number; id?: string; at?: { x: number; rank: number } }

/** Where a right press or a long press asks for the menu, or null when the press is not for it. */
export function menuAt(e: React.MouseEvent, { canvas, world, hidden, layout, toChart, rootsBelow }: {
  canvas: HTMLDivElement | null; world: HTMLDivElement | null; hidden: (id: string) => boolean; layout: Layout
  toChart: (x: number, y: number) => { x: number; y: number }; rootsBelow: boolean
}): CanvasPoint | null {
  const card = (e.target as HTMLElement).closest?.('.pcard') as HTMLElement | null
  const id = card?.dataset.person
  const pointer = (e.nativeEvent as PointerEvent).pointerType
  if (card && (pointer === 'touch' || pointer === 'pen')) { e.preventDefault(); return null }
  if (!id && e.target !== canvas && e.target !== world) return null
  if (id && hidden(id)) return null
  e.preventDefault()
  // Where a person added from this menu should stand: the chart's x, and the generation row nearest to the press.
  const point = toChart(e.clientX, e.clientY)
  const tops = [...new Set([...layout.cards.values()].map((c) => c.y))].sort((a, b) => a - b)
  const nearest = tops.length ? tops.reduce((best, y, i) => (Math.abs(y + 40 - point.y) < Math.abs(tops[best] + 40 - point.y) ? i : best), 0) : 0
  const rank = rootsBelow ? tops.length - 1 - nearest : nearest
  return { x: Math.min(inApp(e.clientX), appWidth() - 250), y: Math.min(e.clientY, appHeight() - (id ? 320 : 260)), id, at: id ? undefined : { x: point.x, rank } }
}

export function CanvasMenu({ menu, onClose, add, onShowEveryone }: { menu: CanvasPoint | null; onClose: () => void; add: (type: QuickType, id: string) => void; onShowEveryone: () => void }) {
  const app = useApp()
  const { t, me, graph, byId } = app
  return (
    <Menu open={!!menu} onOpenChange={(o) => { if (!o) onClose() }} modal={false}>
      <MenuTrigger asChild><span aria-hidden className="pointer-events-none fixed size-0" style={{ left: menu?.x ?? 0, top: menu?.y ?? 0 }} /></MenuTrigger>
      <MenuContent data-canvas-menu align="start" side="bottom" sideOffset={0} className="z-[60] min-w-56" onContextMenu={(e) => e.preventDefault()}>
        {menu?.id ? (
          <>
            <MenuLabel className="max-w-64 break-anywhere font-normal">{personName(byId.get(menu.id)!) || t('Untitled')}</MenuLabel>
            <MenuItem icon={UserRound} onSelect={() => { const id = menu.id!; onClose(); app.focus(id, { center: true }) }}>{t('Open the card')}</MenuItem>
            {app.canEdit && (
              <>
                <MenuItem icon={Users} onSelect={() => { const id = menu.id!; onClose(); add('parent', id) }}>{t('Add parent')}</MenuItem>
                <MenuItem icon={Heart} onSelect={() => { const id = menu.id!; onClose(); add('spouse', id) }}>{t('Add spouse')}</MenuItem>
                <MenuItem icon={Baby} onSelect={() => { const id = menu.id!; onClose(); add('child', id) }}>{t('Add child')}</MenuItem>
                <MenuSeparator />
                <MenuItem action="delete" onSelect={() => { const id = menu.id!; onClose(); app.commands.deletePerson(id) }}>{t('Delete person')}</MenuItem>
              </>
            )}
          </>
        ) : menu && (
          <>
            {app.canEdit && <MenuItem icon={UserPlus} data-warm="add" onSelect={() => { const at = menu.at; onClose(); app.commands.addPerson(at) }}>{t('Add a person with no relation')}</MenuItem>}
            {app.canEdit && <MenuItem icon={FileUp} data-warm="import" onSelect={() => { onClose(); app.commands.importFile() }}>{t('Add people from a file')}</MenuItem>}
            <MenuItem action="search" data-warm="search" onSelect={() => { onClose(); app.commands.search() }}>{t('Find a person')}</MenuItem>
            <MenuItem action="fit" onSelect={() => { onClose(); onShowEveryone() }}>{t('Show everyone')}</MenuItem>
            <MenuItem icon={FlipVertical2} onSelect={() => { onClose(); app.commands.flip() }}>{t('Flip the chart')}</MenuItem>
            {may(me, 'archive.download') && graph.persons.length > 0 && (
              <>
                <MenuSeparator />
                <MenuItem action="delete" onSelect={() => { onClose(); app.commands.clearAll() }}>{t('Delete the whole chart')}</MenuItem>
              </>
            )}
          </>
        )}
      </MenuContent>
    </Menu>
  )
}
