// A page's icon, from the value stored with the page: a Lucide icon whatever the page held (a legacy emoji, nothing, a
// name without its prefix; see lib/icons.ts). Always an <svg>, never text, so no emoji is ever drawn.
import { FileText } from 'lucide-react'
import { iconName } from '@/lib/icons'
import { cn } from '@/lib/utils'
import { MARKER_ICONS, MarkerIcon } from './genogram-icons'
import { PAGE_ICON_SET } from './page-icon-set'

export function PageIcon({ icon, size = 16, className }: { icon?: string | null; size?: number; className?: string }) {
  const name = iconName(icon)
  const Known = PAGE_ICON_SET[name] ?? MARKER_ICONS[name]
  const cls = cn('page-icon flex-none', size === 16 && 'size-4', className)
  if (Known) return <Known size={size} className={cls} aria-hidden data-icon={name} />
  // Another Lucide icon found by search: it loads when first shown, and the page's own default stands in meanwhile.
  return <span className="contents" data-icon={name}><MarkerIcon name={name} size={size} className={cls} aria-hidden /></span>
}

export { FileText as DefaultPageIcon }
