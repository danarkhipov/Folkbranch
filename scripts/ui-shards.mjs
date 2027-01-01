// Approximate seconds from CI summaries and local browser runs. New checks get a typical cost until measured.
const seconds = {
  'about-popover': 19,
  'assistant-chart-edits': 10,
  'assistant-dock': 24,
  'assistant-entry': 33,
  'assistant-layers': 13,
  'assistant-panel': 18,
  'assistant-toggle': 39,
  'card-rows': 45,
  'card-tabs': 36,
  'chart-drag': 33,
  'chart-marks': 22,
  'chronicle-editor': 17,
  'chronicle-layers': 14,
  'chronicle-playback': 14,
  'date-format': 9,
  'dev-login': 12,
  'dialog-controls': 57,
  'editor-icons': 40,
  'editor-save': 175,
  'editor-save-leaving': 89,
  'editor-side-menu': 88,
  'family-overview': 33,
  'family-overview@1000': 15,
  'fields-look': 187,
  'fit-all': 51,
  'fit-all@300': 49,
  'gaps': 148,
  'genogram': 53,
  'genogram-tab': 35,
  'kit-gallery': 122,
  'languages': 57,
  'layout': 28,
  'link-panel': 127,
  'loader': 10,
  'loader-local-proof': 8,
  'loader-reveal': 120,
  'loader-reveal@600': 35,
  'loader-smooth': 32,
  'loader-smooth@1500': 35,
  'map': 248,
  'map-chronicle': 148,
  'map-layers': 29,
  'marker-hover': 239,
  'marker-list': 33,
  'mention-pages': 25,
  'more-menu': 132,
  'names-full': 9,
  'one-float': 145,
  'open-state': 228,
  'own-marker': 19,
  'page-icons': 12,
  'pages-layout': 43,
  'pages-root': 72,
  'pages-ux': 145,
  'panel-exclusivity@laptop': 100,
  'panel-exclusivity@phone': 190,
  'panel-exclusivity@phone-412': 190,
  'panel-exclusivity@phone-narrow': 190,
  'panel-exclusivity@tablet-800': 100,
  'panel-exclusivity@tablet-landscape': 100,
  'panel-exclusivity@tablet-portrait': 100,
  'paper-zoom': 90,
  'perf-sidebars': 53,
  'person-pages': 32,
  'phone-bar': 110,
  'plus-axis': 69,
  'print-gallery': 34,
  'print-legend': 126,
  'rail-hint': 17,
  'save-indicator': 141,
  'access-questions': 25,
  'settings-ai': 30,
  'settings-layout': 54,
  'smoke': 5,
  'stats-choice@390': 8,
  'stats-choice@914': 7,
  'story-ask': 12,
  'sync-collab': 38,
  'tablet-panels': 200,
  'tie-dialogs': 66,
  'toast': 58,
  'toast-placement': 10,
  'update-notice': 9,
  'update-safety': 91,
  'width-914': 81,
}

// Longest jobs first, always on the least loaded runner. Do not reorder checks within a runner.
export function uiShards(checks, count, dedicated) {
  // Reserve the last runner for a hardware-sensitive check, keeping the rest balanced.
  if (dedicated) {
    const single = checks.filter(c => c.name === dedicated)
    if (count < 2 || single.length !== 1) throw new Error('A dedicated shard needs one matching check and at least two shards')
    return [...uiShards(checks.filter(c => c.name !== dedicated), count - 1), ...uiShards(single, 1)]
  }
  const loads = Array(count).fill(0)
  const assigned = new Map()
  const cost = (check) => seconds[check.name] ?? 40
  for (const check of [...checks].sort((a, b) => cost(b) - cost(a))) {
    const index = loads.indexOf(Math.min(...loads))
    loads[index] += cost(check)
    assigned.set(check, index)
  }
  return loads.map((seconds, index) => ({ seconds, checks: checks.filter(check => assigned.get(check) === index) }))
}
