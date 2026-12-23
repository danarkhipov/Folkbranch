'use client'
import type { Person } from '@/lib/types'
import { Portrait } from './portrait'

/** Apart from the pickers, which bring a search list with them: the first screen needs only this. */
export function Mini({ person, size = 24 }: { person: Person; size?: number }) {
  return (
    <span className="block flex-none overflow-hidden rounded-full" style={{ width: size, height: size }}>
      <Portrait person={person} />
    </span>
  )
}
