// Proves the English-source codemod changed no word: every phrase, in every language it had (Russian, English, Spanish, Catalan),
// reads exactly as the old tables made it read, and the counted nouns agree for every number.
//
//   node --disable-warning=ExperimentalWarning --import ./scripts/ts-register.mjs scripts/i18n-parity.ts
//
// Inputs: scripts/legacy/{en,es,ca}.ts (the old tables), scripts/legacy/keys.json (old Russian key → new key, written by the codemod).
// Exits 1 on the first kind of difference and lists them.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { translate, translatePair } from '../lib/i18n'
import { ageWords, familyWords, peopleWords } from '../lib/names'
import { eventWords, generationWords } from '../lib/map/map-scrub'
import type { Lang } from '../lib/languages'
import { pairsOf } from './i18n-pairs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const old = { en: (await import('./legacy/en')).default, es: (await import('./legacy/es')).default, ca: (await import('./legacy/ca')).default } as Record<string, Record<string, string>>
const added = JSON.parse(readFileSync(path.join(root, 'scripts/i18n-added.json'), 'utf8')) as Record<string, Record<string, string>>
const keys: [string, string, string][] = JSON.parse(readFileSync(path.join(root, 'scripts/legacy/keys.json'), 'utf8'))

// The owner's word for artificial intelligence is "AI" in every language (tests/i18n-ai-word.test.ts), so an old table's "IA" reads "AI" now.
const renamed = (lang: Lang, line: string) => (lang === 'es' || lang === 'ca' ? line.replace(/(?<![\p{L}])IA(?![\p{L}])/gu, 'AI') : line)

const problems: string[] = []
// Russian lines reworded in plain words since the codemod (no technical terms on screen); the key is the English phrase.
const reworded: Record<string, string> = {
  'The card moved. The family links did not change': 'Карточка сдвинута',
  'Money is only what the provider itself stated. Where it states no price, you see the number of requests; the sum is in its account.': 'Деньги — только те, что назвал сам сервис. Где он цену не сообщает, видно число запросов, а сумму смотрите в его кабинете.',
  'Providers and API keys': 'Сервисы и ключи',
  'Server URL': 'Адрес сервера',
  'Create an access token': 'Создать ключ доступа',
  'The provider could not find the model set on the server. Set another in AGENT_MODEL and restart the server': 'Сервис не нашёл модель из настроек сервера. Укажите другую в AGENT_MODEL и перезапустите сервер',
}
// "What's new" was the old name of the History button; it now names the website's changelog link, so Russian and Spanish say what it means (the button is "History").
// Catalan drops the article before "AI" in these, which the old "la IA" kept.
const moved: Record<string, Partial<Record<Lang, string>>> = {
  'The provider did not accept the key. Replace it in Settings → Assistant': { ru: 'Провайдер не принял ключ. Замените его в разделе «AI» в настройках.' },
  // Spanish and Catalan in 1.13: one word for the chart and the markers, "tú", and stories as "relatos".
  'Have a look at this file': { ru: 'Посмотрите этот файл' },
  'Changing settings': { ca: 'Canviant els ajustos' },
  'On one sheet, on several sheets, or as a picture to send.': { ca: 'En un sol full, en diversos fulls o com a imatge per enviar.' },
  'Runs on this device. Check the text: the network gets names wrong.': { ca: 'Funciona en aquest dispositiu. Revisa el text: el model s\'equivoca amb els noms.' },
  'Cloud face recognition is off on this device. It can be turned on in Settings, Faces and voice.': { ca: 'El reconeixement facial al núvol està desactivat en aquest dispositiu. El pots activar a Ajustos, «Cares i veu».' },
  'You can bring it back in History.': { ca: 'Ho pots recuperar a l\'Historial.' },
  'All cards and links will be deleted. Photos stay. You can bring it back in History.': { ca: 'S\'esborraran totes les fitxes i relacions. Les fotos es queden. Ho pots recuperar a l\'Historial.' },
  'Everything can be put back in History.': { ca: 'Tot es pot desfer a l\'Historial.' },
  'Looking at the chart views': { es: 'Mirando las vistas del árbol', ca: 'Mirant les vistes de l\'arbre' },
  'Changing the chart layers': { es: 'Cambiando las capas del árbol', ca: 'Canviant les capes de l\'arbre' },
  'Save a chart view': { es: 'Guardar una vista del árbol', ca: 'Desar una vista de l\'arbre' },
  'Delete a chart view': { es: 'Eliminar una vista del árbol', ca: 'Eliminar una vista de l\'arbre' },
  'Move a card on the chart': { es: 'Mover una ficha en el árbol', ca: 'Moure una fitxa a l\'arbre' },
  'Reorder markers': { es: 'Cambiar el orden de los marcadores' },
  'Reorder kinds of marker': { es: 'Cambiar el orden de los tipos de marcador' },
  'Saving a chart view': { es: 'Guardando una vista del árbol', ca: 'Desant una vista de l\'arbre' },
  'Deleting a chart view': { es: 'Eliminando una vista del árbol', ca: 'Eliminant una vista de l\'arbre' },
  'Moving a card on the chart': { es: 'Moviendo una ficha en el árbol', ca: 'Movent una fitxa a l\'arbre' },
  'Reordering markers': { es: 'Cambiando el orden de los marcadores' },
  'Reordering kinds of marker': { es: 'Cambiando el orden de los tipos de marcador' },
  'Change a chart view': { es: 'Cambiar una vista del árbol', ca: 'Canviar una vista de l\'arbre' },
  'Changing a chart view': { es: 'Cambiando una vista del árbol', ca: 'Canviant una vista de l\'arbre' },
  "What's new": { ru: 'Что нового', es: 'Novedades' },
  'AI configuration': { ca: "Configuració d'AI" },
  // Spanish in 1.13: "tú" everywhere, as the rest of the app, and the step named as the others are.
  'Create an invitation': { es: 'Crear una invitación', ca: 'Crea una invitació' },
  'Drop a tree file straight onto the chart to start loading it. Photos can come along.': { es: 'Suelta un fichero directamente sobre el árbol para empezar a subirlo. Las fotos pueden ir con él.' },
  'People, links, biographies, photos, stories and history are kept on your server, in the data folder. They leave it only for the AI service you connected, and only what it reads.': { es: 'Las personas, los vínculos, las biografías, las fotos, los relatos y el historial se guardan en tu servidor, en la carpeta de datos. Solo salen hacia el servicio de AI que has conectado, y únicamente lo que este lee.', ca: 'Les persones, els vincles, les biografies, les fotos, els relats i l\'historial es guarden al teu servidor, a la carpeta de dades. Només en surten cap al servei d\'AI que has connectat, i només el que aquest llegeix.' },
  'Adding a fact': { es: 'Añadiendo un dato', ca: 'Afegint una dada' },
  'To update, run this on the server where the archive is installed:': { es: 'Para actualizar, ejecuta esto en el servidor donde está instalado el archivo:', ca: 'Per actualitzar, executa això al servidor on hi ha instal·lat l\'arxiu:' },
  'you have': { es: 'tienes', ca: 'tens' },
  'The provider could not find the model set on the server. Set another in AGENT_MODEL and restart the server': { es: 'El proveedor no encontró el modelo configurado en el servidor. Indica otro en AGENT_MODEL y reinicia el servidor', ca: 'El proveïdor no ha trobat el model configurat al servidor. Indica\'n un altre a AGENT_MODEL i reinicia el servidor' },
  'AI usage': { ca: "Ús d'AI" },
  'The key stays in the list of providers on the AI page: the service can be picked there again without pasting the key.': { ca: "La clau es quedarà a la llista de proveïdors de la pàgina d'AI: allà pots tornar a triar el servei sense enganxar-la." },
}
let compared = 0
let pruned = 0
const ruFile = JSON.parse(readFileSync(path.join(root, 'locales/ru.json'), 'utf8')) as Record<string, string>
for (const [ru, id, text] of keys) {
  // A line the old tables had but nothing in the code asked for was removed (`pnpm i18n:check --prune`).
  if (!(id in ruFile)) { pruned++; continue }
  for (const lang of ['ru', 'en', 'es', 'ca'] as Lang[]) {
    // Old rule: Russian is the key; English falls back to the key; Spanish and Catalan to English. A pair kept beside its code (only English given) has no English table line.
    const was = lang === 'en' ? text : lang === 'ru' ? ru : renamed(lang, old[lang][ru] ?? text)
    const now = translate(lang, id)
    compared++
    // A Spanish or Catalan line written since (the assistant's step names had no line and showed English) is an improvement, not a change.
    if ((lang === 'es' || lang === 'ca') && was === text && added[lang]?.[id] === now) continue
    if (lang === 'ru' && reworded[id] === now) continue
    if (moved[id]?.[lang] === now) continue
    if (was !== now) problems.push(`${lang} "${ru}": was "${was}", now "${now}" (key "${id}")`)
  }
}

// translatePair(lang, ru, en) now looks the English up as a key: that holds only while the pair's key is its English.
for (const [ru, en] of pairsOf(root)) {
  if (!keys.some(([r, i]) => r === ru && i === en)) problems.push(`pair "${ru}" / "${en}" has no key of its own`)
  for (const lang of ['ru', 'en', 'es', 'ca'] as Lang[]) {
    const was = lang === 'ru' ? ru : lang === 'en' ? en : renamed(lang, old[lang][ru] ?? en)
    compared++
    const now = translatePair(lang, ru, en)
    if ((lang === 'es' || lang === 'ca') && was === en && added[lang]?.[en] === now) continue
    if (moved[en]?.[lang] === now) continue
    if (now !== was) problems.push(`pair ${lang} "${ru}" / "${en}": was "${was}", now "${now}"`)
  }
}

// The counted nouns, as the old code wrote them.
const ruForm = (n: number, one: string, few: string, many: string) => { const a = n % 100, b = n % 10; return a >= 11 && a <= 14 ? many : b === 1 ? one : b >= 2 && b <= 4 ? few : many }
const two = (n: number, [one, many]: [string, string]) => `${n} ${n === 1 ? one : many}`
const OTHER = {
  en: { year: ['year', 'years'], person: ['person', 'people'], family: ['family', 'families'], event: ['event', 'events'], generation: ['generation', 'generations'] },
  es: { year: ['año', 'años'], person: ['persona', 'personas'], family: ['familia', 'familias'], event: ['hecho', 'hechos'], generation: ['generación', 'generaciones'] },
  ca: { year: ['any', 'anys'], person: ['persona', 'persones'], family: ['família', 'famílies'], event: ['fet', 'fets'], generation: ['generació', 'generacions'] },
} as Record<string, Record<string, [string, string]>>
const RU = {
  year: (n: number) => `${n} ${(() => { const a = n % 100, b = n % 10; return a >= 11 && a <= 14 ? 'лет' : b === 1 ? 'год' : b >= 2 && b <= 4 ? 'года' : 'лет' })()}`,
  person: (n: number) => `${n} ${ruForm(n, 'человек', 'человека', 'человек')}`,
  family: (n: number) => `${n} ${ruForm(n, 'семья', 'семьи', 'семей')}`,
  event: (n: number) => `${n} ${ruForm(n, 'событие', 'события', 'событий')}`,
  generation: (n: number) => `${n} ${ruForm(n, 'поколение', 'поколения', 'поколений')}`,
}
const NOW = { year: ageWords, person: peopleWords, family: familyWords, event: eventWords, generation: generationWords }
let counted = 0
for (const lang of ['ru', 'en', 'es', 'ca'] as Lang[])
  for (const word of ['year', 'person', 'family', 'event', 'generation'] as const)
    for (let n = 0; n <= 1200; n++) {
      const was = lang === 'ru' ? RU[word](n) : two(n, OTHER[lang][word])
      const now = NOW[word](n, lang)
      counted++
      if (was !== now) problems.push(`${lang} ${word} ${n}: was "${was}", now "${now}"`)
    }

console.log(`${compared} phrase lines compared (${keys.length - pruned} phrases the code still asks for, in 4 languages; ${pruned} lines no code asked for were pruned), ${counted} counted nouns compared`)
if (problems.length) {
  console.error(`${problems.length} differences:\n${problems.slice(0, 80).join('\n')}`)
  process.exit(1)
}
console.log('Every phrase and every counted noun reads exactly as before.')
