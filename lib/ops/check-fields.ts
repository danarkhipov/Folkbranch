import { z } from 'zod'
import { OpError } from '../op-error'

// Synchronous compare and write. Used by the server and the demo worker, after checking access.
// Only fields in the patch can be compared, plus the other half of a union end and the two people it joins.
export function checkFields(row: Record<string, unknown>, patch: Record<string, unknown>, raw: unknown, related: string[] = []) {
  if (raw === undefined) return
  const seen = z.record(z.string(), z.unknown()).parse(raw)
  for (const field of [...Object.keys(patch), ...related]) {
    if (Object.hasOwn(seen, field) && row[field] !== seen[field] && row[field] !== patch[field]) throw new OpError(409, 'changed by someone else meanwhile: ' + field)
  }
}
