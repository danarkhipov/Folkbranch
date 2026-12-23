// Runs INSIDE a release: prints its genogram catalogues (markers, their groups, relationship kinds) as JSON.
import path from 'node:path'
const load = (p) => import(path.join(process.env.TAG_DIR, p))
const m = await load('lib/genogram-catalogue.ts')
const t = await load('lib/genogram-ties-catalogue.ts').catch(() => null)
console.log('\nCATALOGUE ' + JSON.stringify({
  markers: m.MARKERS.map((x) => ({ id: x.id, category: x.category, sensitive: !!x.sensitive, sensitiveWhileLiving: !!x.sensitiveWhileLiving, optIn: !!x.optIn, editorsOnly: !!x.editorsOnly })),
  categories: m.MARKER_CATEGORIES.map((c) => ({ id: c.id, label: c.label })),
  ties: t ? t.TIES.map((x) => ({ id: x.id, category: x.category, sensitive: !!x.sensitive })) : [],
  tieCategories: t ? t.TIE_CATEGORIES.map((c) => c.id) : [],
}))
process.exit(0)
