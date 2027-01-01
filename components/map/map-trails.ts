// Where people have been. The last years of a journey are drawn in ink, thick at the traveller and thinning to a
// hairline behind, so the way of travel shows while it happens; a followed person's journeys carry one arrowhead
// each. A person's last finished journey stays as a faint ghost on a canvas of its own, drawn as one stroke at one
// capped ink, for a generation and then it is gone: the map shows where each one came from most recently, not a web
// of every move ever made. The person followed or under the pointer shows their whole route. Close in, a route of
// another region is left out rather than crossing the view; the one followed keeps its own curves at every zoom. A
// short ring marks an event as it happens.
// The one entry of the trail files: map-trail-pen, -ghost, -live, -recent, -thread.
export { agePulses, FAR_ZOOM, GHOST_YEARS, ghostInk, legTooFar, PULSE_MS, recentInk, RECENT_YEARS, type LineDraw, type Pulse, type TrailState } from './map-trail-pen'
export { drawGhost, ghostKey } from './map-trail-ghost'
export { drawTrails } from './map-trail-live'
