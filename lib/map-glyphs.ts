import type { EventKind } from './map-timeline'

/**
 * One quiet glyph per kind of event, in the map's ink: on the map's marks and in its key. Drawn as SVG on the 24 grid, each
 * one centred on 12,12 by its own box: a text character ("*", "†", "·") sits wherever its font put it in the em box and showed
 * up to two pixels high in its circle. The strokes come from Lucide (asterisk, infinity, house, pencil).
 */
const SHAPES: Record<EventKind, string> = {
  birth: '<path d="M12 5v14"/><path d="m18.065 8.496-12.125 7"/><path d="m5.94 8.504 12.125 7"/>',
  death: '<path d="M12 4v16"/><path d="M7 9h10"/>',
  union: '<path d="M6 16c5 0 7-8 12-8a4 4 0 0 1 0 8c-5 0-7-8-12-8a4 4 0 1 0 0 8"/>',
  move: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  work: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
  other: '<circle cx="12" cy="12" r="1.5"/>',
}

/** The markup of the glyph's svg, for a mark made in the DOM by hand (the map's) or set as the content of its circle. */
export const glyphSvg = (kind: EventKind): string => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SHAPES[kind]}</svg>`
