import { z } from 'zod'
import { OpError } from '../op-error'
import { entryInput, entryVersion, KEY } from './chronicle'

export const chroniclePutInput = z.object({ key: z.string().max(80).regex(KEY), entry: entryInput, seen: z.number().nullable().optional() })
export const chronicleDeleteInput = z.object({ key: z.string().max(80).regex(KEY), seen: z.number().nullable().optional() })

export const chronicleVersion = (_actor: unknown, x: { key: string; seen?: number | null }) => {
  const current = entryVersion(x.key)
  if (current !== null && x.seen === undefined) throw new OpError(428, 'A version is required: read the entry and pass its updatedAt')
  return { ...x, seen: x.seen === undefined ? null : x.seen }
}
