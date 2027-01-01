/**
 * What a page of an older version sends, brought to what this server applies: the one place for compatibility shims
 * (docs/UPDATE-SAFETY.md, "Compatibility policy"). A page of protocol `MIN_CLIENT_PROTOCOL` or newer has its writes taken;
 * each step `UPGRADES[n]` turns a change of protocol n into one of protocol n + 1. The recorded payloads of every protocol
 * a server still accepts live in tests/fixtures/sync-protocol/v<n>/, and tests/sync-compat.test.ts sends each of them here.
 *
 * Rules for a new step: never invent what the page did not say (a missing `seen` stays missing: the change then applies as it
 * always did); never widen what a change may do; a change that cannot be expressed in the new protocol is refused with a reason
 * (`Incompatible`), which the page keeps in its recovery list.
 */
import { MIN_CLIENT_PROTOCOL, SYNC_PROTOCOL } from '@/lib/sync/protocol'

export interface WireChange { id: string; entity: string; op: string; key: string; payload: Record<string, unknown>; tempId?: string }

export class Incompatible extends Error {}

export const UPGRADES: Record<number, (m: WireChange) => WireChange> = {
  /**
   * 1 → 2: protocol 1 had no `page.delete` or `person.delete` (pages and cards were deleted through REST) and its deletes said
   * nothing of what the page saw; such a delete keeps its old meaning (applied if the record is still there). Nothing else changed.
   */
  1: (m) => {
    if (`${m.entity}.${m.op}` === 'page.delete' || `${m.entity}.${m.op}` === 'person.delete') throw new Incompatible(`${m.entity}.${m.op} did not exist in protocol 1`)
    return m
  },
  // Do not interpret a new private field write as if an older page could have sent it.
  2: (m) => {
    const name = m.entity + '.' + m.op
    if (['contact.update', 'media.update', 'page.meta'].includes(name)) throw new Incompatible(name + ' requires protocol 3')
    return m
  },
}

/** A change from a page of `protocol`, as this server applies it. */
export function upgrade(m: WireChange, protocol: number): WireChange {
  if (protocol < MIN_CLIENT_PROTOCOL) throw new Incompatible('this page is from a version this server no longer takes writes from')
  let out = m
  for (let at = protocol; at < SYNC_PROTOCOL; at++) {
    const step = UPGRADES[at]
    if (!step) throw new Incompatible(`no upgrade from protocol ${at}`)
    out = step(out)
  }
  return out
}
