'use client'
import { useEffect, useRef, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { useT } from '@/lib/client'
import { copyText } from '@/lib/util/clipboard'
import { cn } from '@/lib/utils'
import { Button } from './button'

export function CopyButton({ value, primary }: { value: string; primary?: boolean }) {
  const t = useT()
  const [done, setDone] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  return (
    <Button type="button" size="sm" variant={primary ? 'primary' : 'secondary'} onClick={async () => {
      if (!await copyText(value)) return
      setDone(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setDone(false), 2000)
    }}>{done ? <Check /> : <Copy />}{t(done ? 'Copied' : 'Copy')}</Button>
  )
}

/** A value to take elsewhere: an address, a link, a command. Never cut short, since it gets copied whole; where the two do not fit side by side, the button goes under it. */
export function CopyField({ value, label, primary, multiline, className }: { value: string; label?: string; primary?: boolean; multiline?: boolean; className?: string }) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-1', className)}>
      {label && <span className="text-xs text-ink-soft">{label}</span>}
      <div className={cn('flex min-w-0 gap-2 rounded-lg bg-muted p-1.5 pl-3', multiline ? 'flex-col items-start pr-3 pb-2.5 pt-2.5' : 'flex-wrap items-center justify-end')}>
        <code className={cn('min-w-0 text-xs break-all', multiline ? 'w-full flex-1 whitespace-pre-wrap' : 'flex-[1_1_9rem]')}>{value}</code>
        <CopyButton value={value} primary={primary} />
      </div>
    </div>
  )
}
