'use client'
import { Button } from '@/components/ui/button'
// The page's icon as a button that opens the choice (the picker of page-icon-picker.tsx); where nothing can be changed, only the icon.
import { useState } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useT } from '@/lib/client'
import { cn } from '@/lib/utils'
import { PageIcon } from './page-icon'
import { PageIconPicker } from './page-icon-picker'

export function PageIconButton({ icon, canEdit, onPick, className, size = 'row' }: { icon?: string; canEdit: boolean; onPick: (icon: string) => void; className?: string; size?: 'row' | 'title' }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const face = <PageIcon icon={icon} className={size === 'title' ? 'size-[.7em] text-ink-soft' : undefined} />
  const box = cn('grid flex-none place-items-center', size === 'title' ? 'h-[1.15em] w-[1.2em] phone:size-11' : 'size-6', className)
  if (!canEdit) return <span className={box}>{face}</span>
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="bare" tabIndex={size === 'row' ? -1 : 0} data-page-icon="" className={cn(box, 'rounded hover:bg-border')} aria-label={t('Page icon')} onClick={(e) => e.stopPropagation()}>{face}</Button>
      </PopoverTrigger>
      <PopoverContent size="auto" align="start" className="p-1.5" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
        <PageIconPicker value={icon ?? ''} onPick={(i) => { setOpen(false); onPick(i) }} />
      </PopoverContent>
    </Popover>
  )
}
