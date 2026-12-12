// One ink drawing per topic. The same paths serve as the small timeline icons.
const topics = {
  tree: 'M12 8v5M5 16v-3h14v3M9 2h6v6H9zM2 16h6v6H2zM16 16h6v6h-6z',
  update: 'M3 11a9 9 0 1 1 2 7M3 4v7h6M12 7v9m-4-4 4 4 4-4',
  map: 'M2 6l7-3 6 3 7-3v15l-7 3-6-3-7 3zM9 3v15M15 6v15',
  voice: 'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0M12 18v4M9 22h6',
  book: 'M12 6Q7 2 2 4v15q5-2 10 2 5-4 10-2V4q-5-2-10 2v15',
}

export function icon(topic) {
  if (!topics[topic]) throw Error('Unknown release topic ' + topic)
  return `<svg width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.6" viewBox="0 0 24 24"><path d="${topics[topic]}"/></svg>`
}

const portrait = (x, y, src) => `<circle cx="${x}" cy="${y}" r="32" fill="#fffaf0"/><image href="/assets/${src}.webp" x="${x-28}" y="${y-28}" width="56" height="56" preserveAspectRatio="xMidYMid slice" style="clip-path:circle(49% at center)"/>`
const art = {
  '1.10.0': `<path d="M120 51v74M62 125h116"/><circle cx="120" cy="125" r="3" fill="currentColor"/><path d="M69 109Q120 70 171 109M69 104Q120 65 171 104" stroke="#507766"/>${portrait(120,41,'elena')}${portrait(55,125,'ivan')}${portrait(185,125,'anna')}<g transform="translate(260 28) rotate(-5 75 60)" fill="#fffaf0"><rect width="143" height="128" rx="6"/><path d="M24 30h62M24 51h92M24 66h87M24 81h55M24 96h73"/><path fill="#af5434" d="M105 0h19v36l-10-8-9 8z"/></g>`,
  '1.9.0': `<path d="M0 90Q92 35 159 87T278 80T440 76" stroke="#a7c5c3" stroke-width="13"/><path stroke-dasharray="4 5" d="M40 42L202 100 360 37"/><circle cx="40" cy="42" r="5" fill="currentColor"/><circle cx="360" cy="37" r="5" fill="currentColor"/>${portrait(202,96,'elena')}<path d="M34 150h372m-320 0v-10m80 10v-10m80 10v-10m80 10v-10"/><circle cx="246" cy="150" r="7" fill="#fffaf0"/>`,
  '1.8.0': `<path d="M220 42v32h-80v52" stroke-dasharray="4 6"/><path d="M220 42v32h80v52" stroke="#507766" stroke-width="3"/>${portrait(220,40,'elena')}${portrait(300,129,'anna')}<path d="M112 115h56v32h-56z" stroke-dasharray="4 6"/><path d="M167 118q41 30 85 0m-17-4 17 4-4 16"/>`,
}
export function illustration(version) {
  return art[version] ? `<svg class="drawing" viewBox="0 0 440 180" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">${art[version]}</svg>` : ''
}
