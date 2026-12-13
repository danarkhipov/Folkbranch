import { z } from 'zod'
import * as genogram from '../../ops/genogram'
import * as ties from '../../ops/ties'
import { human, open } from '../route-primitives'

export const genogramRoutes = [
  open('marker-kinds', "The archive's own genogram marker kinds and the catalogue kinds it hides", ({ actor }) => genogram.listMarkerKinds(actor)),
  human('POST', 'marker-kinds', 'Add a genogram marker kind of the archive\'s own', async ({ actor, body }) => genogram.saveMarkerKind(actor, null, await body())),
  human('PUT', 'marker-kinds/:id', 'Change a marker kind of the archive\'s own, or hide a catalogue one from the picker', async ({ actor, params, body }) => genogram.saveMarkerKind(actor, params.id, await body())),
  human('DELETE', 'marker-kinds/:id', 'Delete a marker kind of the archive\'s own; cards that carry it lose that marker in the same change', ({ actor, params }) => genogram.deleteMarkerKind(actor, params.id)),
  human('GET', 'marker-kinds/:id/uses', 'How many cards carry a marker kind', ({ actor, params }) => genogram.markerUses(actor, params.id)),
  human('POST', 'marker-kinds/order', 'Put the archive\'s own marker kinds in this order', async ({ actor, body }) => genogram.orderMarkerKinds(actor, z.object({ ids: z.array(z.string()).max(500) }).parse(await body()).ids)),
  open('tie-kinds', 'Kinds of relationship line between two people, with the ones the archive hides from the picker; readers are not told about sensitive kinds', ({ actor }) => ties.listTieKinds(actor)),
  open('genogram', 'Whether markers of sexuality and gender identity are offered', () => ({ identity: genogram.identityMarkersOn() })),
  human('PUT', 'genogram', 'Offer markers of sexuality and gender identity, or not (owner)', async ({ actor, body }) => genogram.setIdentityMarkers(actor, z.object({ identity: z.boolean() }).parse(await body()).identity)),
]
