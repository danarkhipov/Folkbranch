'use client'
// A marker kind's badge: the icon in a disc of the kind's colour. Its own file so the marker editor and the genogram
// parts can both use it without importing each other.
import { RowBadge } from '@/components/ui/card-row'
import { colorOf, isColor, type MarkerKind } from '@/lib/genogram'
import { MarkerIcon } from './genogram-icons'

/** The kind's icon in a disc of its category's colour: the kit's badge (the neutral tint when the kind has no colour). */
export function MarkerBadge({ kind, size = 22, className }: { kind: MarkerKind; size?: number; className?: string }) {
  return (
    <RowBadge color={isColor(kind.color) ? colorOf(kind.color) : null} size={size} className={className}>
      <MarkerIcon name={kind.icon} size={Math.round(size * 0.6)} strokeWidth={2} />
    </RowBadge>
  )
}
