// The places editor can check the coast without starting Leaflet or loading the atlas renderer.
export { isOnLand, loadLand, type Land } from '@/lib/land'

export const loadPlaceMap = () => Promise.all([import('./place-map'), import('leaflet')]).then(([m]) => m.PlaceMap)
