// The atlas's place names in other languages, built once from scripts/atlas-city-names.tsv (English, Russian, Ukrainian):
//   node scripts/atlas-names.mjs
// Writes public/atlas/names-ru.json and names-uk.json ({ "English name": "local name" }) for the cities, and adds the
// ISO 3166 code to every country row of public/atlas/labels.json as a fifth item, so the page names a country with
// Intl.DisplayNames in any language. (scripts/build-atlas.mjs writes the same code when it rebuilds the labels.)
// Cities without a line here keep their English name.
import fs from 'node:fs'
import path from 'node:path'

const OUT = path.resolve('public/atlas')
const labelsFile = `${OUT}/labels.json`
const labels = JSON.parse(fs.readFileSync(labelsFile, 'utf8'))

// Country names Natural Earth shortens, to the code.
const ALIAS = {
  Vatican: 'VA', 'Marshall Is.': 'MH', 'N. Mariana Is.': 'MP', 'U.S. Virgin Is.': 'VI', 'United States of America': 'US', 'S. Geo. and the Is.': 'GS',
  'Br. Indian Ocean Ter.': 'IO', 'Saint Helena': 'SH', 'Pitcairn Is.': 'PN', 'Falkland Is.': 'FK', 'Cayman Is.': 'KY', 'British Virgin Is.': 'VG',
  'Turks and Caicos Is.': 'TC', Turkey: 'TR', 'Trinidad and Tobago': 'TT', eSwatini: 'SZ', 'S. Sudan': 'SS', 'Solomon Is.': 'SB',
  'São Tomé and Principe': 'ST', 'St. Vin. and Gren.': 'VC', 'Saint Lucia': 'LC', 'St. Kitts and Nevis': 'KN', 'Cook Is.': 'CK', 'W. Sahara': 'EH',
  Palestine: 'PS', 'St. Pierre and Miquelon': 'PM', 'Wallis and Futuna Is.': 'WF', 'St-Martin': 'MF', 'St-Barthélemy': 'BL', 'Fr. Polynesia': 'PF',
  'Fr. S. Antarctic Lands': 'TF', Åland: 'AX', 'Eq. Guinea': 'GQ', 'Dominican Rep.': 'DO', 'Faeroe Is.': 'FO', "Côte d'Ivoire": 'CI',
  'Dem. Rep. Congo': 'CD', Congo: 'CG', Macao: 'MO', 'Hong Kong': 'HK', 'Central African Rep.': 'CF', 'Cabo Verde': 'CV', Myanmar: 'MM',
  'Bosnia and Herz.': 'BA', 'Indian Ocean Ter.': 'IO', 'Heard I. and McDonald Is.': 'HM', 'Antigua and Barb.': 'AG',
}
const en = new Intl.DisplayNames('en', { type: 'region' })
const byName = {}
for (let a = 65; a < 91; a++) for (let b = 65; b < 91; b++) {
  const code = String.fromCharCode(a, b)
  try { const n = en.of(code); if (n && n !== code) byName[n] = code } catch { /* not a region */ }
}
const missing = []
labels.countries = labels.countries.map(([name, lat, lon, rank]) => {
  const iso = ALIAS[name] ?? byName[name]
  if (!iso) missing.push(name)
  return iso ? [name, lat, lon, rank, iso] : [name, lat, lon, rank]
})
fs.writeFileSync(labelsFile, JSON.stringify(labels))
console.log('countries without a code (kept in English):', missing.join(', ') || 'none')

const rows = fs.readFileSync(path.resolve('scripts/atlas-city-names.tsv'), 'utf8').split('\n').filter(Boolean).map((l) => l.split('\t'))
for (const [i, lang] of [[1, 'ru'], [2, 'uk']]) {
  const table = {}
  for (const row of rows) if (row[i] && row[i] !== row[0]) table[row[0]] = row[i]
  fs.writeFileSync(`${OUT}/names-${lang}.json`, JSON.stringify(table))
}
const have = new Set(rows.map((r) => r[0]))
const absent = [...new Set(labels.cities.filter((c) => c[3] <= 3).map((c) => c[0]))].filter((n) => !have.has(n))
console.log('shown cities without a line:', absent.join(', ') || 'none')
