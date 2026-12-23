'use client'
import { useRef, type ComponentProps } from 'react'
import { Command } from 'cmdk'
import { cn } from '@/lib/utils'
import { actionLabel } from './actions'
import { ActionIcon } from './action-button'
import { CloseButton } from './icon-button'
import { Input, inputClass } from './input'

type SearchProps = Pick<ComponentProps<'input'>, 'role' | 'aria-expanded' | 'aria-controls' | 'aria-activedescendant' | 'aria-label' | 'placeholder' | 'autoFocus' | 'onKeyDown' | 'className'> & {
  value: string
  onValueChange: (value: string) => void
  /** Keep cmdk's list navigation, filtering and active descendant. */
  command?: boolean
}

export function SearchField({ value, onValueChange, command, className, placeholder = actionLabel('search'), ...props }: SearchProps) {
  const ref = useRef<HTMLInputElement>(null)
  const field = 'ps-8 pe-8 pointer-coarse:pe-11 appearance-none [&::-webkit-search-cancel-button]:hidden'
  return (
    <div data-kit="search-field" className={cn('relative min-w-0 shrink-0', className)}>
      <ActionIcon action="search" className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-ink-faint" />
      {command ? (
        <Command.Input placeholder={placeholder} {...props} ref={ref} data-slot="command-input" className={cn(inputClass, 'h-(--h-sm)', field)} value={value} onValueChange={onValueChange} />
      ) : (
        <Input placeholder={placeholder} {...props} ref={ref} type="search" size="sm" className={field} value={value} onChange={(e) => onValueChange(e.target.value)} />
      )}
      {value && <CloseButton action="clear" size="inline" className="absolute end-0 top-1/2 size-8 -translate-y-1/2 text-ink-soft"
        onMouseDown={(e) => e.preventDefault()}
        onKeyDown={(e) => { if (e.key === 'Enter') e.stopPropagation() }}
        onClick={() => { onValueChange(''); ref.current?.focus() }} />}
    </div>
  )
}
