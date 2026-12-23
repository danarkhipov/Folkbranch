import * as places from './places'

const PLACE_FIELDS = new Set(['place', 'birthPlace', 'deathPlace'])
function namedPlaces(value: unknown, out: places.NamedPlace[] = []): places.NamedPlace[] {
  if (Array.isArray(value)) value.forEach((v) => namedPlaces(v, out))
  else if (value && typeof value === 'object') {
    const object = value as Record<string, unknown>
    for (const [key, item] of Object.entries(object)) {
      if (typeof item === 'string' && PLACE_FIELDS.has(key) && item.trim()) out.push({ text: item, id: typeof object[`${key}Id`] === 'string' ? object[`${key}Id`] as string : null })
      else if (item && typeof item === 'object') namedPlaces(item, out)
    }
  }
  return out
}

export function withPlaces<T>(args: unknown, answer: T): T & { places?: places.PlaceWarning[] } {
  const warnings = places.placeWarnings(namedPlaces(args))
  return (warnings.length && answer && typeof answer === 'object' ? { ...answer, places: warnings } : answer) as T & { places?: places.PlaceWarning[] }
}
