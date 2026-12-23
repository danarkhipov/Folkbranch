// Checking the markers on a card before they are written, and the kinds a card may carry. Kept apart from
// lib/ops/genogram.ts so lib/ops/people.ts can use it without an import cycle; genogram.ts re-exports all of it.
import { getDb, schema } from '../db'
import { catalogueMarker, IDENTITY_SETTING, markerRules } from '../genogram'
import type { Marker } from '../types'
import { getSetting } from './app-config'
import { OpError } from './core'
import { assertRange } from './date-range'

/** The archive's marker kind rows, as stored. */
export const markerKindRows = () => getDb().select().from(schema.markerKinds).all()

/** Whether a kind is one a card may carry: the catalogue's, or one of the archive's own. */
export const knownKinds = () => markerRules(markerKindRows()).known

/** Whether the owner offers markers of sexuality and gender identity in the picker. Off until turned on. */
export const identityMarkersOn = () => getSetting(IDENTITY_SETTING) === '1'

/**
 * A card's markers before they are written: each kind must exist, and one id stands for one marker. Markers of sexuality
 * and gender identity are the owner's choice: until the owner turns them on, none can be added by anyone, through the
 * page, the API or an agent. One the archive already holds (put there while they were on) stays, and may move in a merge.
 */
export function checkMarkers(markers: Marker[] | undefined, dates?: { was: readonly Marker[] }) {
  if (!markers) return
  // A range is checked only when asked (an edit, not an import) and only for a marker whose dates are new: one an older version saved with its end before its start can still have its note changed.
  if (dates) for (const m of markers) {
    const was = dates.was.find((w) => w.id === m.id)
    if (was && (was.from ?? '') === (m.from ?? '') && (was.to ?? '') === (m.to ?? '')) continue
    assertRange(m.from, m.to)
  }
  const known = knownKinds()
  const bad = markers.find((m) => !known(m.kind))
  if (bad) throw new OpError(400, `unknown marker kind: ${bad.kind} (ids are in list_markers)`)
  if (new Set(markers.map((m) => m.id)).size !== markers.length) throw new OpError(400, 'the same marker is listed twice')
  const optIn = markers.filter((m) => catalogueMarker(m.kind)?.optIn)
  if (optIn.length && !identityMarkersOn()) {
    const held = new Set(cardsWith(...optIn.map((m) => m.kind)).flatMap((p) => (JSON.parse(p.markers) as Marker[]).map((m) => m.id)))
    if (optIn.some((m) => !held.has(m.id))) throw new OpError(403, 'markers of sexuality and gender identity are off: only the owner can turn them on, in Settings → Genogram')
  }
  assertEditorsOnly(markers)
}

/**
 * No new marker of a kind for editors alone may be opened to readers. One a card already says that about (chosen before
 * the rule) stays as it is, so the card's other edits go through: readers are never sent it either way.
 */
function assertEditorsOnly(markers: Marker[]) {
  const opened = markers.filter((m) => m.visibility === 'readers')
  if (!opened.length) return
  const rules = markerRules(markerKindRows())
  const asked = opened.filter((m) => rules.editorsOnly.has(m.kind))
  if (!asked.length) return
  const held = new Set(cardsWith(...asked.map((m) => m.kind)).flatMap((p) => (JSON.parse(p.markers) as Marker[]).filter((m) => m.visibility === 'readers').map((m) => `${m.id} ${m.kind}`)))
  if (asked.some((m) => !held.has(`${m.id} ${m.kind}`))) throw new OpError(400, 'markers of this kind are seen only by editors: they cannot be shown to readers')
}

/** The cards that carry any of these kinds, for counting them and for the identity switch. */
export function cardsWith(...kinds: string[]) {
  return getDb().select({ id: schema.persons.id, markers: schema.persons.markers }).from(schema.persons).all()
    .filter((p) => (JSON.parse(p.markers) as Marker[]).some((m) => kinds.includes(m.kind)))
}

/** Opening a marker to relatives is not consent to send it to a model. */
export function agentMarkerFilter() {
  const rows = markerKindRows()
  const rules = markerRules(rows)
  const health = new Set(rows.filter((r) => !r.builtin && r.category === 'health').map((r) => r.id))
  return (m: Marker, living: boolean) => rules.known(m.kind) && !rules.sensitive.has(m.kind)
    && !health.has(m.kind) && catalogueMarker(m.kind)?.category !== 'health'
    && !(living && rules.whileLiving.has(m.kind)) && m.visibility !== 'editors'
}
