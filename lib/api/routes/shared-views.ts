import * as views from '../../ops/views'
import { route } from '../route-primitives'

/** The same view operations and route contracts run in HTTP and the browser worker. */
export const viewRoutes = [
  route('GET', 'views', 'tree.read', 'Saved ways to look at the family', ({ actor }) => views.listViews(actor)),
  route('POST', 'views', 'view.edit', 'Save a view', async ({ actor, body }) => views.createView(actor, await body())),
  route('DELETE', 'views/:id', 'view.delete', 'Delete a view', ({ actor, params }) => views.deleteView(actor, params.id)),
  route('PUT', 'views/:id/pin', 'view.edit', 'Place a card by hand, or let it go', async ({ actor, params, body }) => views.setPin(actor, params.id, await body())),
  route('DELETE', 'views/:id/pins', 'view.edit', 'Let every card go', ({ actor, params }) => views.clearPins(actor, params.id)),
]
