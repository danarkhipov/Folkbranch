// Share the exact import with offline preparation. A second import site can produce
// a different Next.js entry chunk that still needs the network on the first visit.
export const loadMap = () => import('./map-view')
