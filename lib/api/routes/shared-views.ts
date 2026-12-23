import * as views from '../../ops/views'
import { human, open } from '../route-primitives'

/** The same view operations and route contracts run in HTTP and the browser worker. */
export const viewRoutes = [
  open('views', 'Saved ways to look at the family', ({ actor }) => views.listViews(actor)),
  human('POST', 'views', 'Save a view', async ({ actor, body }) => views.createView(actor, await body())),
  human('DELETE', 'views/:id', 'Delete a view', ({ actor, params }) => views.deleteView(actor, params.id)),
  human('PUT', 'views/:id/pin', 'Place a card by hand, or let it go', async ({ actor, params, body }) => views.setPin(actor, params.id, await body())),
  human('DELETE', 'views/:id/pins', 'Let every card go', ({ actor, params }) => views.clearPins(actor, params.id)),
]
