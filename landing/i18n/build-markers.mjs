// Writes the genogram markers panel and the count above it on the four home pages from what the app itself has: the
// generated catalogues, the app's icon components and its locale files. No marker, group or number is typed here.
//   node landing/i18n/build-markers.mjs           rewrite the pages (build-home.py runs this)
//   node landing/i18n/build-markers.mjs --check   fail if a page is behind the catalogue
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const root = fileURLToPath(new URL('../..', import.meta.url))
const check = process.argv.includes('--check')

// Group heading icons are the site's own choice: the app's catalogue gives a group a colour, not an icon.
const GROUP_ICONS = {
  roles: 'Users', bonds: 'Link2', strengths: 'Sprout', patterns: 'Repeat2', life: 'CalendarDays',
  achievements: 'Award', history: 'Landmark', faith: 'BookOpen', identity: 'Fingerprint', gender: 'VenusAndMars',
  health: 'HeartPulse', safety: 'Scale', loss: 'Flower2',
}

const { outputFiles } = await build({
  stdin: {
    contents: `
      export { MARKER_CATEGORIES, MARKERS, MARKER_PALETTE } from '@/lib/genogram-catalogue'
      export { TIES } from '@/lib/genogram-ties-catalogue'
      export { MARKER_ICONS } from '@/components/genogram-icons'
      export { ${Object.values(GROUP_ICONS).join(', ')} } from 'lucide-react'
      export { createElement } from 'react'
      export { renderToStaticMarkup } from 'react-dom/server'`,
    resolveDir: root,
    loader: 'ts',
  },
  bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', logLevel: 'error',
  define: { 'process.env.NODE_ENV': '"production"' },
})
const loaded = { exports: {} }
new Function('module', 'exports', 'require', outputFiles[0].text)(loaded, loaded.exports, createRequire(import.meta.url))
const app = loaded.exports
const { MARKER_CATEGORIES, MARKERS, MARKER_PALETTE, TIES, MARKER_ICONS } = app

// A landing branch can sit on an older app than the one its pages describe (the release is not merged yet). Then the
// last generated panel is kept from the cache instead of going back to fewer markers.
const cacheFile = path.join(root, 'landing/i18n/markers-cache.json')
let cache = {}
try { cache = JSON.parse(readFileSync(cacheFile, 'utf8')) } catch {}
const older = MARKERS.length < (cache.en?.markers ?? 0)
// The note above the cards says who sees what. It names these kinds, so stop if the app's rules change under it.
const kinds = (test) => MARKERS.filter(test).map((m) => m.id).sort().join()
if (!older && (kinds((m) => m.optIn) !== kinds((m) => m.category === 'gender') ||
    kinds((m) => m.editorsOnly) !== kinds((m) => m.category === 'gender' || m.id === 'jehovahs-witness')))
  throw new Error('Who sees which marker has changed: rewrite the note in landing/i18n/build-markers.mjs')

const plural = (lang, n, forms) => forms[new Intl.PluralRules(lang).select(n)] ?? forms.other
const n = MARKERS.length
const COPY = {
  ru: {
    file: 'landing/site/ru/index.html',
    title: 'Значки генограммы',
    region: 'Темы значков',
    counts: `${TIES.length} ${plural('ru', TIES.length, { one: 'вид', few: 'вида', many: 'видов' })} линий и ${n} ${plural('ru', n, { one: 'значок', few: 'значка', many: 'значков' })}`,
    all: `Показать все ${n} ${plural('ru', n, { one: 'значок', few: 'значка', many: 'значков' })} ↓`,
    note: 'Читатели видят не всё: деликатные значки по умолчанию скрыты. Значки сексуальности и гендера выключены, пока владелец их не включит; они, как и значок «Свидетели Иеговы», не показываются читателям и по ссылке для просмотра никогда.',
  },
  en: {
    file: 'landing/site/index.html',
    title: 'Genogram markers',
    region: 'Symbol themes',
    counts: `${TIES.length} line types and ${n} symbols`,
    all: `Show all ${n} symbols ↓`,
    note: 'Readers do not see everything: sensitive symbols are hidden by default. Sexuality and gender symbols are off until the owner turns them on; they and the Jehovah’s Witnesses symbol are never shown to readers or view links.',
  },
  es: {
    file: 'landing/site/es/index.html',
    title: 'Marcadores del genograma',
    region: 'Temas de los símbolos',
    counts: `${TIES.length} tipos de líneas y ${n} símbolos`,
    all: `Mostrar los ${n} símbolos ↓`,
    note: 'Los lectores no lo ven todo: los símbolos delicados están ocultos por defecto. Los de sexualidad y género siguen desactivados hasta que el propietario los active; nunca se muestran a los lectores ni por enlace de vista, como tampoco el de Testigos de Jehová.',
  },
  ca: {
    file: 'landing/site/ca/index.html',
    title: 'Símbols del genograma',
    region: 'Temes dels símbols',
    counts: `${TIES.length} tipus de línia i ${n} símbols`,
    all: `Mostra els ${n} símbols ↓`,
    note: 'Els lectors no ho veuen tot: els símbols delicats estan amagats per defecte. Els de sexualitat i gènere estan desactivats fins que el propietari els activi; no es mostren mai als lectors ni per enllaç de visualització, com tampoc el de Testimonis de Jehovà.',
  },
}

// Packs the opened cards. The address follows the content, as for the site's other long-lived assets.
const packer = createHash('sha256').update(readFileSync(path.join(root, 'landing/site/assets/badge-pack.js'))).digest('hex').slice(0, 10)
const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
// One stroke weight for Lucide, Tabler and the app's own outlines.
const svg = (Icon) => app.renderToStaticMarkup(app.createElement(Icon, { size: 23, strokeWidth: 1.65, 'aria-hidden': true }))

function panel(lang) {
  const copy = COPY[lang]
  const locale = lang === 'en' ? {} : JSON.parse(readFileSync(path.join(root, `locales/${lang}.json`), 'utf8'))
  // English is the key of the app's locales.
  const word = (en) => {
    const out = lang === 'en' ? en : locale[en]
    if (!out) throw new Error(`locales/${lang}.json has no "${en}"`)
    return escape(out)
  }
  const cards = MARKER_CATEGORIES.map((group) => {
    const Heading = app[GROUP_ICONS[group.id]]
    if (!Heading) throw new Error(`No heading icon for the marker group ${group.id}: add it to GROUP_ICONS`)
    const { fg, bg } = MARKER_PALETTE[group.color].light
    // Groups whose own description says who sees them show it, in the app's words.
    const rule = /\breaders\b/.test(group.description) ? `<p class="badgeRule">${word(group.description)}</p>` : ''
    const items = MARKERS.filter((m) => m.category === group.id).map((m) => {
      const Icon = MARKER_ICONS[m.icon]
      if (!Icon) throw new Error(`The app has no icon ${m.icon} (marker ${m.id})`)
      return `<span data-kind="${m.id}"><i style="background:${bg};color:${fg}">${svg(Icon)}</i>${word(m.label)}</span>`
    }).join('')
    return `<div class="badgeTopic">\n<article data-group="${group.id}"><h4>${svg(Heading)}${word(group.label)}</h4>${rule}<div>${items}</div></article></div>`
  }).join('')
  return `<section id="markers" class="badgePanel deferArt">\n<h3>${copy.title}</h3><p class="badgeNote">${copy.note}</p><div id="badges" class="badges" role="region" aria-label="${copy.region}">${cards}</div><button class="catalog" aria-controls="badges" aria-expanded="false">${copy.all}</button><script defer src="/assets/badge-pack.js?v=${packer}"></script></section>`
}

const behind = []
for (const [lang, copy] of Object.entries(COPY)) {
  const file = path.join(root, copy.file)
  const before = readFileSync(file, 'utf8')
  const slot = /<section[^>]*class="badgePanel deferArt">[\s\S]*?<\/section>|<!--markers-->/
  const heading = /(<h3 data-marker-counts>)[^<]*/
  if (!slot.test(before) || !heading.test(before)) throw new Error(`${copy.file}: no place for the markers`)
  const html = older ? cache[lang].panel : panel(lang)
  const counts = older ? cache[lang].counts : copy.counts
  if (!older) cache[lang] = { markers: MARKERS.length, panel: html, counts }
  const after = before.replace(slot, () => html).replace(heading, (_, open) => open + counts)
  if (after === before) continue
  if (check) behind.push(copy.file)
  else writeFileSync(file, after)
}
if (!check && !older) writeFileSync(cacheFile, JSON.stringify(cache, null, 1) + '\n')
if (behind.length) {
  console.error(`Behind the catalogue, run node landing/i18n/build-markers.mjs:\n${behind.join('\n')}`)
  process.exit(1)
}
console.log(`${check ? 'checked' : 'wrote'} ${MARKER_CATEGORIES.length} groups, ${n} markers, ${TIES.length} line types in ${Object.keys(COPY).length} languages`)
