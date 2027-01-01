import { z } from 'zod'
import * as genogram from '../../ops/genogram'
import * as ties from '../../ops/ties'
import { route } from '../route-primitives'

export const genogramRoutes = [
  route('GET', 'marker-kinds', 'tree.read', "The archive's own genogram marker kinds and the catalogue kinds it hides", ({ actor }) => genogram.listMarkerKinds(actor)),
  route('POST', 'marker-kinds', 'genogram.edit', 'Add a genogram marker kind of the archive\'s own', async ({ actor, body }) => genogram.saveMarkerKind(actor, null, await body())),
  route('PUT', 'marker-kinds/:id', 'genogram.edit', 'Change a marker kind of the archive\'s own, or hide a catalogue one from the picker', async ({ actor, params, body }) => genogram.saveMarkerKind(actor, params.id, await body())),
  route('DELETE', 'marker-kinds/:id', 'genogram.delete', 'Delete a marker kind of the archive\'s own; cards that carry it lose that marker in the same change', ({ actor, params }) => genogram.deleteMarkerKind(actor, params.id)),
  route('GET', 'marker-kinds/:id/uses', 'genogram.edit', 'How many cards carry a marker kind', ({ actor, params }) => genogram.markerUses(actor, params.id)),
  route('POST', 'marker-kinds/order', 'genogram.edit', 'Put the archive\'s own marker kinds in this order', async ({ actor, body }) => genogram.orderMarkerKinds(actor, z.object({ ids: z.array(z.string()).max(500) }).parse(await body()).ids)),
  route('GET', 'tie-kinds', 'tree.read', 'Kinds of relationship line between two people, with the ones the archive hides from the picker; readers are not told about sensitive kinds', ({ actor }) => ties.listTieKinds(actor)),
  route('GET', 'genogram', 'tree.read', 'Whether markers of sexuality and gender identity are offered', () => ({ identity: genogram.identityMarkersOn() })),
  route('PUT', 'genogram', 'visibility.edit', 'Offer markers of sexuality and gender identity, or not (owner)', async ({ actor, body }) => genogram.setIdentityMarkers(actor, z.object({ identity: z.boolean() }).parse(await body()).identity)),
]
