'use client'
// Who else is editing this page right now: a small chip with how many, their names on it for a screen reader and in its title,
// and a dot in each one's cursor colour. Their cursors in the text are BlockNote's own, drawn in the same colours.
import { useEffect, useState } from 'react'
import { Users } from 'lucide-react'
import type { Awareness } from 'y-protocols/awareness'
import { Chip } from '@/components/ui/chip'
import { useWords } from '@/lib/client'
import { translate } from '@/lib/i18n'

interface Someone { id: number; name: string; color: string }

export function Collaborators({ awareness }: { awareness: Awareness }) {
  const { t, lang } = useWords()
  const [others, setOthers] = useState<Someone[]>([])
  useEffect(() => {
    const read = () => {
      const list: Someone[] = []
      awareness.getStates().forEach((state, id) => {
        const user = (state as { user?: { name?: string; color?: string } }).user
        if (id !== awareness.clientID && user?.name) list.push({ id, name: user.name, color: user.color ?? '#3f6169' })
      })
      setOthers((was) => (JSON.stringify(was) === JSON.stringify(list) ? was : list))
    }
    read()
    awareness.on('change', read)
    return () => awareness.off('change', read)
  }, [awareness])
  if (!others.length) return null
  const names = [...new Set(others.map((o) => o.name))]
  const label = names.length === 1 ? t('{name} is editing this page').replace('{name}', names[0]) : translate(lang, '{count} people are editing this page', { count: names.length })
  return (
    <Chip tone="info" size="sm" data-collaborators={names.length} title={`${label}: ${names.join(', ')}`} aria-label={`${label}: ${names.join(', ')}`} className="mt-[.55em] flex-none font-sans text-xs font-normal leading-none"
      leading={<Users size={12} aria-hidden />}>
      <span aria-hidden className="flex -space-x-1">{others.slice(0, 4).map((o) => <span key={o.id} className="size-2 rounded-full ring-1 ring-white" style={{ background: o.color }} />)}</span>
      <span aria-hidden>{names.length}</span>
    </Chip>
  )
}
