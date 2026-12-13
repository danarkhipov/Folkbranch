'use client'
import { createContext, useContext, useId, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** What a Field tells the control inside it: the ids of its hint and error (for aria-describedby) and whether it is in error. */
const FieldContext = createContext<{ describedBy?: string; invalid?: boolean }>({})

/** The accessibility props a control takes from the Field around it: Input, Textarea, Select and Checkbox merge them in. */
export function useFieldProps(own?: { 'aria-describedby'?: string; 'aria-invalid'?: boolean | 'true' | 'false' | 'grammar' | 'spelling' }) {
  const f = useContext(FieldContext)
  const describedBy = [own?.['aria-describedby'], f.describedBy].filter(Boolean).join(' ') || undefined
  const invalid = own?.['aria-invalid'] ?? (f.invalid ? true : undefined)
  return { 'aria-describedby': describedBy, 'aria-invalid': invalid }
}

/**
 * The one frame of a form control: its name above (or beside, `layout="inline"`), the control, then one line saying what it does
 * (`hint`) and, when something is wrong, one line saying what (`error`, announced). The name is the control's label (the control
 * stands inside it, so a click on the name reaches it; `group` is for several controls under one name: a named group, no label
 * around them); hint and error are wired to the control with aria-describedby by the
 * kit's Input, Textarea, Select and Checkbox. A control that is not one of those names itself with aria-label.
 */
export function Field({ label, hint, error, required, layout = 'stacked', group, className, children }: {
  label: ReactNode
  hint?: ReactNode
  error?: ReactNode
  required?: boolean
  layout?: 'stacked' | 'inline'
  group?: boolean
  className?: string
  children: ReactNode
}) {
  const id = useId()
  const hintId = hint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined
  return (
    <FieldContext.Provider value={{ describedBy, invalid: !!error }}>
      <div data-kit="field" className={cn('flex min-w-0 flex-col gap-1 text-xs text-ink-soft', className)}>
        {group ? (
          <div role="group" aria-labelledby={`${id}-label`} className="flex min-w-0 flex-col gap-1">
            <span id={`${id}-label`}>{label}{required && <span aria-hidden className="ml-0.5 text-destructive"> *</span>}</span>
            {children}
          </div>
        ) : (
          <label className={cn('flex min-w-0 gap-1', layout === 'inline' ? 'flex-row items-center gap-2' : 'flex-col')}>
            <span>{label}{required && <span aria-hidden className="ml-0.5 text-destructive"> *</span>}</span>
            {children}
          </label>
        )}
        {hint && <span id={hintId} className="leading-snug text-pretty">{hint}</span>}
        {error && <span id={errorId} role="alert" className="leading-snug text-pretty text-destructive">{error}</span>}
      </div>
    </FieldContext.Provider>
  )
}
