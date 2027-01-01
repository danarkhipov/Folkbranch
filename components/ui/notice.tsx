import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

/**
 * A line that says what went wrong (`error`, the default: announced) or what is worth knowing (`info`). One look everywhere:
 * red for an error, soft ink for the rest. `boxed` puts it on a soft ground, for one that stands by itself; `size` is the
 * text's (`inherit`: that of the words around it).
 *
 *   {error && <Notice>{t('Could not save')}: {error}</Notice>}
 *   <Notice tone="info" boxed>{t('…')}</Notice>
 */
export function Notice({ tone = 'error', size = 'xs', boxed, className, role, ...props }: ComponentProps<'p'> & { tone?: 'error' | 'info'; size?: 'xs' | 'sm' | 'inherit'; boxed?: boolean }) {
  return <p data-kit="notice" role={role ?? (tone === 'error' ? 'alert' : undefined)} className={cn(boxed && 'rounded-lg bg-muted px-3 py-2', size === 'xs' ? 'text-xs' : size === 'sm' ? 'text-sm' : undefined, tone === 'error' ? 'text-destructive' : 'text-ink-soft', className)} {...props} />
}
