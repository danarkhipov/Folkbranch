// Share the exact import with offline preparation. A second import site can produce
// a different Next.js entry chunk that still needs the network on the first visit.
// Leaflet comes with it: without the library there is no map, so a lost file is a part that did not load (components/lazy.tsx).
export const loadMap = () => Promise.all([import('./map-view'), import('leaflet')]).then(([view]) => view)
