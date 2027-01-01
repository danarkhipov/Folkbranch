// A request a program may send again (an answer lost on the way, a retry): with an `Idempotency-Key` header it is carried
// out once and the same answer is given each time. The note that it was carried out is written in the change's own
// transaction, in the table the app's own pages use for the same promise (sync_receipts), and kept as long.
import { createHash } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { getDb, schema } from '../db'
import { type Actor, OpError, withTransactionHook } from './core'

const running = new Map<string, Promise<unknown>>()

export async function once<T>(actor: Actor, path: string, key: string, run: () => Promise<T>): Promise<T> {
  if (key.length > 200) throw new OpError(400, 'Idempotency-Key is too long')
  // A key is the sender's own: another account or token with the same words is another request.
  const id = `rest:${createHash('sha256').update(JSON.stringify([actor.tokenId ?? actor.userId, path, key])).digest('base64url')}`
  const flying = running.get(id)
  if (flying) return flying as Promise<T>
  const receipts = schema.syncReceipts
  const known = getDb().select({ result: receipts.result }).from(receipts).where(eq(receipts.id, id)).get()
  if (known) {
    // Done, and the server stopped before the answer was noted: better to say so than to make it twice.
    if (known.result === null) throw new OpError(409, 'this request was already carried out')
    return JSON.parse(known.result) as T
  }
  const note = () => { getDb().insert(receipts).values({ id, userId: actor.userId, at: Date.now() }).onConflictDoNothing().run() }
  const job = (async () => {
    const { result, ran } = await withTransactionHook(note, run)
    if (!ran) note()
    getDb().update(receipts).set({ result: JSON.stringify(result ?? { ok: true }) }).where(eq(receipts.id, id)).run()
    return result
  })()
  running.set(id, job)
  try { return await job } finally { running.delete(id) }
}
