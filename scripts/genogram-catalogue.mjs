// Builds lib/genogram-catalogue.ts and components/genogram-icons.tsx from the researched catalogue of genogram markers
// (a JSON array of categories, each with its markers; kept with the product notes, not in this repository), and puts its
// Russian words into locales/ru.json (English is the key). Other languages are translated by people:
// `pnpm i18n:check` lists what they still lack.
//
// With `--ties` it also builds lib/genogram-ties-catalogue.ts from the catalogue of relationship lines between two people
// (categories, each with its kinds), and puts those Russian words in locales/ru.json too.
//
//   node scripts/genogram-catalogue.mjs <path to catalogue.json> [--ties <path to relationships.json>]
//
// Ids never change once released: they are stored on cards and written to GEDCOM.
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const args = process.argv.slice(2)
const tiesAt = args.indexOf('--ties')
const tiesFile = tiesAt < 0 ? null : args[tiesAt + 1]
const file = args.filter((_, i) => tiesAt < 0 || (i !== tiesAt && i !== tiesAt + 1))[0]
if (!file || (tiesAt >= 0 && !tiesFile)) { console.error('usage: node scripts/genogram-catalogue.mjs <catalogue.json> [--ties <relationships.json>]'); process.exit(1) }
const categories = JSON.parse(readFileSync(file, 'utf8'))
// iPadOS may draw these two arrows as colour emoji; U+FE0E asks for the text form.
const textGlyph = (g) => q(g).replace(/[↗↔]/u, '$&\\uFE0E')

// The app's words for who sees what: "readers" and "view links", not "guests".
const appTerms = (s, lang) => (lang === 'ru'
  ? s.replace(/([Сс])крыт([оы]?) от гостей/g, '$1крыт$2 от читателей')
  : s.replace(/([Hh])idden from guests/g, '$1idden from readers'))
// Psychological constructs are the family's observation, credited to who described them (CATALOGUE.md, wording rule 5).
const CREDIT = {
  'anniversary-syndrome': { en: "A major event fell at the same age or date as in an ancestor's life (anniversary syndrome, after Schützenberger).", ru: null },
  'born-after-loss': { en: "Born soon after the death of a sibling or another child in the family (a 'replacement child', after Schützenberger).", ru: 'Родился вскоре после смерти брата, сестры или другого ребёнка в семье («ребёнок-замена», по Шутценбергер).' },
}
// Sexuality and gender identity: off in the picker until the owner turns them on in Settings → Genogram.
const OPT_IN = new Set(['lgbtq', 'transgender', 'lesbian', 'gay', 'bisexual', 'asexual', 'queer', 'nonbinary', 'intersex', 'came-out', 'persecuted-for-orientation'])
// Never shown to readers, view links or a reader's export, whatever an editor chose on the card: the settings promise it.
// Jehovah's Witnesses are banned in some countries, so a family's record of it can put relatives at risk.
const EDITORS_ONLY = new Set([...OPT_IN, 'jehovahs-witness'])
// An archive's own kind put in one of these categories is held to the same rule.
const EDITORS_ONLY_CATEGORIES = new Set(['gender'])
// Icons a person may give a marker of the archive's own: plain and harmless, in addition to the catalogue's.
const OWN_ICONS = ['tag', 'bookmark', 'flag', 'star', 'heart', 'sparkles', 'sun', 'moon', 'leaf', 'tree-deciduous', 'flower-2', 'mountain', 'anchor', 'compass', 'map-pin', 'home', 'key-round', 'book-open', 'pen-tool', 'music', 'camera', 'hammer', 'wrench', 'tractor', 'ship', 'car', 'bike', 'coffee', 'utensils', 'gift', 'trophy', 'gem', 'puzzle', 'lightbulb', 'globe', 'languages', 'users', 'user-round', 'baby', 'dog', 'cat', 'bird', 'fish']

const pascal = (kebab) => kebab.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join('')
const q = (s) => JSON.stringify(s)
// Many plain symbols are emoji too (☮ ♂ ⚠), and iPadOS may draw them in colour: U+FE0E asks for the text form, written as
// an escape so it can be seen. One that is emoji by default (⛺ ♿) may ignore it, so the catalogue must use another.
const markerGlyph = (g) => {
  if (/\p{Emoji_Presentation}/u.test(g)) throw new Error(`glyph ${g} is drawn as an emoji by default: choose another character`)
  return /\p{Emoji}/u.test(g) ? `${q(g).slice(0, -1)}\\uFE0E"` : q(g)
}

const phrases = { ru: {} }
// English is the key: locales/en.json holds only phrases whose English differs from it.
const say = (en, ru) => { phrases.ru[en] = ru }

const families = new Map()
const cats = []
const markers = []
for (const c of categories) {
  families.set(c.colorFamily, c.color)
  const label = appTerms(c.labelEn, 'en'), description = appTerms(c.descriptionEn, 'en')
  say(label, appTerms(c.labelRu, 'ru'))
  say(description, appTerms(c.descriptionRu, 'ru'))
  cats.push(`  { id: ${q(c.id)}, label: ${q(label)}, description: ${q(description)}, color: ${q(c.colorFamily)}${EDITORS_ONLY_CATEGORIES.has(c.id) ? ', editorsOnly: true' : ''} },`)
  for (const m of c.markers) {
    if (EDITORS_ONLY.has(m.id) && !m.sensitive) throw new Error(`Marker ${m.id} is for editors only and must stay sensitive`)
    const credit = CREDIT[m.id]
    const desc = credit?.en ?? m.descriptionEn
    say(m.labelEn, m.labelRu)
    say(desc, credit?.ru ?? m.descriptionRu)
    const flags = [m.sensitive && 'sensitive: true', m.sensitiveWhileLiving && 'sensitiveWhileLiving: true', OPT_IN.has(m.id) && 'optIn: true', EDITORS_ONLY.has(m.id) && 'editorsOnly: true'].filter(Boolean)
    markers.push(`  { id: ${q(m.id)}, category: ${q(c.id)}, icon: ${q(m.icon)}, glyph: ${markerGlyph(m.glyph)}${flags.length ? `, ${flags.join(', ')}` : ''}, label: ${q(m.labelEn)}, description: ${q(desc)} },`)
  }
}
const palette = [...families].map(([name, c]) => `  ${name}: { light: ${JSON.stringify(c.light)}, dark: ${JSON.stringify(c.dark)} },`)

writeFileSync(path.join(root, 'lib/genogram-catalogue.ts'), `// Generated by scripts/genogram-catalogue.mjs from the researched catalogue of genogram markers. Do not edit by hand:
// change the catalogue and run the script again. Ids never change once released: cards and GEDCOM files hold them.
// Labels and descriptions are English phrases, the keys of locales/*.json.

/** Colour families with their light and dark values (text on background at 4.5:1 or more in both). */
export const MARKER_PALETTE = {
${palette.join('\n')}
} as const
export type MarkerColor = keyof typeof MARKER_PALETTE
export const MARKER_COLORS = Object.keys(MARKER_PALETTE) as MarkerColor[]

export interface MarkerCategory {
  id: string
  label: string
  description: string
  color: MarkerColor
  /** The archive's own kinds put here are never shown to readers or view links. */
  editorsOnly?: boolean
}

export interface MarkerDef {
  /** Stable: stored on cards and written to GEDCOM. Never reused for another meaning. */
  id: string
  category: string
  /** A Lucide icon name, kebab-case: components/genogram-icons.tsx draws it. */
  icon: string
  /** A plain character for text, export and print. */
  glyph: string
  /** Health, addiction, violence, loss, secrets: readers and view links never see it unless an editor shows it on purpose. */
  sensitive?: boolean
  /** History that is persecution while the person lives: hidden from readers until the card says they died. */
  sensitiveWhileLiving?: boolean
  /** Offered in the picker only after the owner turns these on (Settings → Genogram). */
  optIn?: boolean
  /** Readers, view links and their exports never see it: an editor cannot open it (sensitive kinds otherwise can be). */
  editorsOnly?: boolean
  label: string
  description: string
}

export const MARKER_CATEGORIES: MarkerCategory[] = [
${cats.join('\n')}
]

export const MARKERS: MarkerDef[] = [
${markers.join('\n')}
]

/** Icons offered for a marker of the archive's own, after the catalogue's. */
export const OWN_ICONS = ${JSON.stringify(OWN_ICONS)}
`)

const icons = [...new Set([...categories.flatMap((c) => c.markers.map((m) => m.icon)), ...OWN_ICONS])].sort()
const lucideIcons = icons.filter((i) => !i.startsWith('tabler:') && !i.startsWith('own:'))
const tablerIcons = icons.filter((i) => i.startsWith('tabler:'))
const ownIcons = icons.filter((i) => i.startsWith('own:'))
const tablerName = (i) => 'Icon' + pascal(i.slice('tabler:'.length))
const iconValue = (i) => i.startsWith('tabler:') ? `asLucide(${tablerName(i)})` : i.startsWith('own:') ? `SPECIAL_MARKER_ICONS[${q(i)}]` : pascal(i)
writeFileSync(path.join(root, 'components/genogram-icons.tsx'), `// Generated by scripts/genogram-catalogue.mjs: every icon a genogram marker can have, imported one by one so the
// bundle carries only these. Any other Lucide icon loads when first shown; an uploaded icon is drawn as a picture.
import { createElement } from 'react'
import { ${lucideIcons.map(pascal).join(', ')}, Tag as Fallback, type LucideIcon, type LucideProps } from 'lucide-react'
${tablerIcons.length ? `import { ${tablerIcons.map(tablerName).join(', ')}, type TablerIcon } from '@tabler/icons-react'\n` : ''}${ownIcons.length ? "import { SPECIAL_MARKER_ICONS } from './genogram-special-icons'\n" : ''}
import { isImageIcon } from '@/lib/marker-image'
import { lazyPart } from './lazy'

${tablerIcons.length ? 'const asLucide = (icon: TablerIcon): LucideIcon => icon as unknown as LucideIcon\n' : ''}
export const MARKER_ICONS: Record<string, LucideIcon> = {
${icons.map((i) => `  ${q(i)}: ${iconValue(i)},`).join('\n')}
}

export const markerIcon = (name: string): LucideIcon => MARKER_ICONS[name] ?? Fallback

const AnyIcon = lazyPart<LucideProps & { name: string }>(() => import('./lucide-icon').then((m) => m.default), {
  // The plain tag stands in until the drawing comes, and stays if it does not.
  stand: (p) => <Fallback {...{ ...p, name: undefined }} />,
})

/**
 * A marker's icon: a catalogue icon at once, any other Lucide icon once its drawing has loaded (a tag until then), or
 * the icon an editor uploaded, as a data URL. That is always an <img>, never inline markup, so an SVG's scripts never run.
 */
export function MarkerIcon({ name, ...props }: LucideProps & { name: string }) {
  if (isImageIcon(name)) {
    const size = props.size ?? 24
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={name} alt="" aria-hidden width={size} height={size} draggable={false} className={props.className} style={{ width: size, height: size, objectFit: 'contain' }} />
  }
  const known = MARKER_ICONS[name]
  if (known) return createElement(known, props)
  return <AnyIcon name={name} {...props} />
}
`)

if (tiesFile) {
  const tieCategories = JSON.parse(readFileSync(tiesFile, 'utf8'))
  // A phrase two catalogues share must read the same in Russian, or the second would silently overwrite the first.
  const table = JSON.parse(readFileSync(path.join(root, 'locales/ru.json'), 'utf8'))
  const sayTie = (en, ru) => {
    const had = phrases.ru[en] ?? table[en]
    if (had !== undefined && had !== ru) { clashes.push(`"${en}" is already translated as "${had}", not "${ru}": reword one of them`); return }
    phrases.ru[en] = ru
  }
  const clashes = []
  const lit = (o) => `{ ${Object.entries(o).map(([k, v]) => `${k}: ${v !== null && typeof v === 'object' ? lit(v) : JSON.stringify(v)}`).join(', ')} }`
  const tieCats = []
  const ties = []
  for (const c of tieCategories) {
    if (!families.has(c.colorFamily)) { console.error(`tie category ${c.id}: unknown colour ${c.colorFamily}`); process.exit(1) }
    const label = appTerms(c.labelEn, 'en'), description = appTerms(c.descriptionEn, 'en')
    sayTie(label, appTerms(c.labelRu, 'ru'))
    sayTie(description, appTerms(c.descriptionRu, 'ru'))
    tieCats.push(`  { id: ${q(c.id)}, label: ${q(label)}, description: ${q(description)}, color: ${q(c.colorFamily)} },`)
    for (const t of c.kinds) {
      const desc = appTerms(t.descriptionEn, 'en')
      sayTie(t.labelEn, t.labelRu)
      sayTie(desc, appTerms(t.descriptionRu, 'ru'))
      const flags = [t.sensitive && 'sensitive: true', t.sensitiveWhileLiving && 'sensitiveWhileLiving: true'].filter(Boolean)
      ties.push(`  { id: ${q(t.id)}, category: ${q(c.id)}, direction: ${q(t.direction)}, glyph: ${textGlyph(t.glyph)}${flags.length ? `, ${flags.join(', ')}` : ''}, line: ${lit(t.line)}, label: ${q(t.labelEn)}, description: ${q(desc)} },`)
    }
  }
  if (clashes.length) { console.error(clashes.join('\n')); process.exit(1) }
  writeFileSync(path.join(root, 'lib/genogram-ties-catalogue.ts'), `// Generated by scripts/genogram-catalogue.mjs from the researched catalogue of relationship lines between two people.
// Do not edit by hand: change the catalogue and run the script again. Ids never change once released: ties and GEDCOM
// files hold them. Labels and descriptions are English phrases, the keys of locales/*.json. Colours are the person
// markers' (lib/genogram-catalogue.ts): a tie takes its category's.
import type { MarkerColor } from './genogram-catalogue'

export interface TieCategory {
  id: string
  label: string
  description: string
  color: MarkerColor
}

/** What stands in the middle of the line. */
export type TieMid = 'bars2' | 'bar1' | 'bars-circle' | 'cross' | 'diamond' | 'dot' | 'coin' | 'plus' | 'star' | 'target'

/**
 * How a tie is drawn: the same few parts for screen, print and image. \`rails\` are parallel lines, \`zigzag\` makes each
 * one jagged, \`mid\` is a symbol at the middle. \`head\` is what a tie that runs one way (direction forward) shows at its
 * end; \`both\` is drawn at both ends of a mutual tie. \`width\` is the stroke in px at 100%: 1.6 when absent.
 */
export interface TieLine {
  rails: 1 | 2 | 3
  dash: 'solid' | 'dotted' | 'dashed'
  zigzag: boolean
  mid?: TieMid
  head?: 'arrow' | 'open' | 'both'
  width?: number
}

/** \`none\`: always mutual. \`required\`: always from A to B. \`optional\`: from A to B, from B to A, or mutual. */
export type TieDirectionRule = 'none' | 'required' | 'optional'

export interface TieDef {
  /** Stable: stored on ties and written to GEDCOM. Never reused for another meaning. Its own namespace: it may equal a person marker's id. */
  id: string
  category: string
  direction: TieDirectionRule
  /** A plain character for text, export and print. */
  glyph: string
  /** Abuse, dependence, secrets: readers and view links never see it unless an editor shows it on purpose. */
  sensitive?: boolean
  /** Hidden from readers until both people are marked as dead. None of the catalogue's kinds is; the archive's own may be. */
  sensitiveWhileLiving?: boolean
  line: TieLine
  label: string
  description: string
}

export const TIE_CATEGORIES: TieCategory[] = [
${tieCats.join('\n')}
]

export const TIES: TieDef[] = [
${ties.join('\n')}
]
`)
  console.log(`${tieCats.length} tie categories, ${ties.length} tie kinds`)
}

for (const lang of ['ru']) {
  const p = path.join(root, `locales/${lang}.json`)
  const table = JSON.parse(readFileSync(p, 'utf8'))
  let added = 0
  for (const [k, v] of Object.entries(phrases[lang])) { if (table[k] !== v) added++; table[k] = v }
  writeFileSync(p, `${JSON.stringify(table, null, 2)}\n`)
  console.log(`${lang}: ${added} phrases written`)
}
console.log(`${cats.length} categories, ${markers.length} markers, ${icons.length} icons`)
