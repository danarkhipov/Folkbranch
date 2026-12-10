// Finding a Lucide icon by the words of its name, for the icon picker of a marker of the archive's own, and telling
// whether a name is one Lucide draws, for the server's check. Names only: the drawings load when shown.
import { LUCIDE_ALIASES, LUCIDE_ICONS } from './lucide-icons'
import type { Lang } from './languages'

const ICONS = new Set(LUCIDE_ICONS)
// Each icon with its older names, so "home" still finds the house.
const WORDS = new Map(LUCIDE_ICONS.map((n) => [n, n]))
for (const [alias, name] of Object.entries(LUCIDE_ALIASES)) WORDS.set(name, `${WORDS.get(name) ?? name} ${alias}`)

// English icon names or keywords, then Russian and Ukrainian stems. Put the most direct match first.
// Alternate stems cover forms like "ребёнок", "ребёнка" and "дети" without requiring a full language stemmer.
const LOCAL_WORDS = [
  ['house home', 'дом жилищ', 'дім дом будин житл осел'],
  ['heart', 'сердц сердеч', 'серц сердеч'],
  ['book', 'книг книж', 'книг книж'],
  ['star', 'звезд звездоч', 'зірк зіроч зор'],
  ['tree', 'дерев', 'дерев'],
  ['cross', 'крест', 'хрес хрест'],
  ['crown', 'корон', 'корон'],
  ['coins banknote wallet', 'деньг денег денеж', 'грош'],
  ['swords shield bomb', 'войн воен воин', 'війн воєн воїн військ'],
  ['medal award', 'медал', 'медал'],
  ['school', 'школ', 'школ'],
  ['stethoscope', 'врач доктор', 'лікар доктор'],
  ['church', 'церкв церков храм', 'церкв церков храм'],
  ['bird', 'птиц птич', 'птах пташ'],
  ['flower', 'цветок цветк цветоч', 'квіт'],
  ['flame', 'огон огня огне плам', 'вогон вогн полум'],
  ['droplet waves', 'вод', 'вод'],
  ['ship sailboat', 'корабл лодк судн', 'корабл човн судн'],
  ['plane', 'самолет', 'літак літач'],
  ['car', 'машин автомобил', 'машин автомобіл автів'],
  ['key', 'ключ', 'ключ'],
  ['lock castle', 'замок замк', 'замок замк'],
  ['hand', 'рук руч', 'рук руч'],
  ['eye', 'глаз', 'оч око'],
  ['eighth-note music', 'музык нот', 'музик нот'],
  ['baby', 'ребен ребят дет младен', 'дит діт малюк немовл'],
  ['user-round heart baby', 'мам материн матер', 'мам материн матір матер'],
  ['user-round baby', 'пап отец отц отцов', 'тат батьк'],
  ['users house-heart', 'семь семе родствен', 'сім родин родич'],
  ['user-round', 'человек человеч персон', 'людин особ персон'],
  ['person-standing', 'мужчин', 'чоловік чоловіч'],
  ['person-standing', 'женщин', 'жін'],
  ['users', 'брат сестр', 'брат сестр'],
  ['armchair user-round', 'бабуш бабул дедуш дедул', 'бабус бабун дід дідус'],
  ['hand-heart handshake', 'друг друз дружб', 'друг друз дружб'],
  ['hand-helping', 'помощ помощ забот', 'допомог турбот догляд'],
  ['handshake', 'рукопожат', 'рукостис'],
  ['dog', 'собак пес псин', 'собак пес псин'],
  ['cat', 'кот кошк котен', 'кіт кот кошен'],
  ['rabbit', 'кролик зайц заяц', 'кролик зайц заєц'],
  ['horse', 'лошад конь', 'кінь коняч'],
  ['fish', 'рыб', 'риб'],
  ['paw-print', 'лап', 'лап'],
  ['bug beetle', 'жук насеком', 'жук комах'],
  ['worm', 'червяк червь', 'черв'],
  ['snail', 'улит', 'равлик'],
  ['feather', 'перо перь перыш', 'перо пір'],
  ['sun', 'солн', 'сонц соняч'],
  ['moon', 'лун', 'місяц'],
  ['cloud', 'облак туч', 'хмар'],
  ['cloud-rain umbrella', 'дожд', 'дощ'],
  ['snowflake snow', 'снег снеж', 'сніг сніж'],
  ['zap cloud-lightning', 'молни гроз', 'блискав гроз'],
  ['wind', 'ветер ветр', 'вітер вітр'],
  ['rainbow', 'радуг', 'веселк'],
  ['mountain', 'гора горы горн', 'гор гора гір'],
  ['waves sailboat', 'море морск озер', 'море морсь озер'],
  ['earth globe', 'земл планет глобус', 'земл планет глобус'],
  ['leaf', 'лист листь', 'лист'],
  ['sprout', 'росток ростк сажен', 'парост саджан'],
  ['tree-pine', 'елк ель сосн', 'ялин ялін сосн'],
  ['tree-palm', 'пальм', 'пальм'],
  ['wheat', 'пшениц колос', 'пшениц колос'],
  ['cherry', 'вишн', 'вишн'],
  ['apple', 'яблок яблоч', 'яблук яблуч'],
  ['grape', 'виноград', 'виноград'],
  ['banana', 'банан', 'банан'],
  ['carrot', 'морков', 'моркв'],
  ['coffee cup-saucer', 'кофе', 'кав'],
  ['cup-saucer', 'чаем чай чашк', 'чаєм чай чашк'],
  ['cake', 'торт', 'торт'],
  ['sandwich', 'бутерброд', 'бутерброд'],
  ['utensils cooking-pot', 'ед ел едой пищ кухн', 'їж харч кухн'],
  ['soup', 'суп', 'суп'],
  ['milk', 'молок', 'молок'],
  ['wine', 'вино вином', 'вино вином'],
  ['beer', 'пив', 'пив'],
  ['gift', 'подар', 'подарун'],
  ['party-popper cake', 'праздник юбиле', 'свят ювіл'],
  ['gem diamond', 'бриллиант алмаз', 'діамант алмаз'],
  ['gem heart-handshake', 'свадьб обруч кольц брак', 'весіл шлюб обруч каблуч'],
  ['calendar', 'календар дат', 'календар дат'],
  ['clock watch', 'час врем', 'годин час'],
  ['hourglass', 'песоч', 'піщан'],
  ['alarm-clock bell', 'будильник', 'будильник'],
  ['map', 'карт', 'мап карт'],
  ['map-pin', 'мест метк', 'місц міт познач'],
  ['compass', 'компас', 'компас'],
  ['map-pin route', 'дорог маршрут', 'дорог шлях маршрут'],
  ['tent', 'палат', 'намет'],
  ['luggage backpack', 'чемодан багаж', 'валіз багаж'],
  ['backpack', 'рюкзак', 'рюкзак наплічник'],
  ['bicycle bike', 'велосипед', 'велосипед'],
  ['bus', 'автобус', 'автобус'],
  ['tram-front train', 'поезд вагон', 'поїзд потяг вагон'],
  ['truck', 'грузов', 'вантажів'],
  ['anchor', 'якор', 'якір якор'],
  ['rocket', 'ракет', 'ракет'],
  ['flag', 'флаг знам', 'прапор знамен'],
  ['building', 'здани строен', 'будівл споруд'],
  ['landmark', 'музе памятник', 'музе пам’ятник'],
  ['castle', 'крепост', 'фортец'],
  ['factory', 'завод фабрик', 'завод фабрик'],
  ['graduation-cap', 'выпуск образован учеб учен', 'випуск освіт навч учн'],
  ['university', 'университет колледж', 'університет коледж'],
  ['library', 'библиот', 'бібліот'],
  ['briefcase', 'работ професси портфел', 'робот профес портфел'],
  ['hammer', 'молот', 'молот'],
  ['wrench', 'гаеч', 'гайков'],
  ['scissors', 'ножниц', 'ножиц'],
  ['lightbulb lamp', 'ламп', 'ламп'],
  ['flashlight', 'фонар', 'ліхтар'],
  ['door', 'двер', 'двер'],
  ['armchair chair', 'кресл стул', 'кріс стілец стільц'],
  ['bed', 'кроват', 'ліжк'],
  ['table', 'стол', 'стіл стол'],
  ['hospital', 'больниц', 'лікарн шпитал'],
  ['pill', 'лекарств таблет', 'лік таблет'],
  ['syringe', 'шприц укол', 'шприц укол щепл'],
  ['brain', 'мозг', 'мозок мозк'],
  ['bone', 'кость кост', 'кіст'],
  ['ear', 'ухо ушн ушам уш', 'вух'],
  ['glasses', 'очки очков', 'окуляр'],
  ['heart-pulse activity', 'пульс здоров', 'пульс здоров'],
  ['bandage', 'бинт повяз', 'бинт пов’яз'],
  ['wheelchair accessibility', 'коляск инвалид', 'візок візк інвалід'],
  ['cigarette', 'сигарет курен', 'сигарет курін'],
  ['skull', 'череп', 'череп'],
  ['cross flower', 'могил похорон', 'могил похорон'],
  ['camera image', 'фото сним', 'фото знім'],
  ['image', 'изображ картин', 'зображ картин'],
  ['film video', 'фильм видео', 'фільм відео'],
  ['headphones', 'наушник', 'навушник'],
  ['mic', 'микрофон', 'мікрофон'],
  ['guitar', 'гитар', 'гітар'],
  ['drum', 'барабан', 'барабан'],
  ['piano', 'пианино фортепиано', 'піаніно фортепіано'],
  ['theater drama', 'театр', 'театр'],
  ['palette brush', 'краск рисован палитр', 'фарб малюван палітр'],
  ['pencil', 'карандаш', 'олівц олівець'],
  ['pen', 'авторуч перьев', 'авторуч'],
  ['file-text', 'документ справк', 'документ довідк'],
  ['scroll', 'свиток свитк', 'сувій суво'],
  ['mail envelope', 'письм конверт почт', 'листув конверт пошт'],
  ['phone', 'телефон', 'телефон'],
  ['monitor laptop', 'компьютер ноутбук', 'комп’ютер ноутбук'],
  ['folder', 'папк', 'тека теку папк'],
  ['archive', 'архив', 'архів'],
  ['tag bookmark', 'ярлык закладк', 'ярлик заклад'],
  ['search', 'поиск луп', 'пошук луп'],
  ['link', 'ссылк', 'посилан'],
  ['message-circle', 'сообщен чат', 'повідомлен чат'],
  ['bell', 'колокол звонок звоноч', 'дзвін дзвіноч'],
  ['shield', 'щит защит', 'щит захист'],
  ['signature', 'подпис', 'підпис'],
  ['trophy', 'кубок кубк трофе', 'кубок кубк трофе'],
  ['award', 'наград', 'нагород'],
  ['target', 'мишен цел', 'мішен ціл'],
  ['dumbbell', 'гантел спорт', 'гантел спорт'],
  ['football volleyball', 'мяч', 'м’яч'],
  ['dice', 'кубик', 'кубик'],
  ['puzzle', 'пазл головолом', 'пазл головолом'],
  ['gamepad', 'геймпад джойстик', 'геймпад джойстик'],
  ['face-slightly-smiling smile', 'улыб', 'усміш посміш'],
  ['face-slightly-frowning frown', 'груст печал', 'сум журб'],
  ['droplet', 'капл', 'крапл'],
  ['umbrella', 'зонт', 'парасол'],
  ['arrow', 'стрел', 'стріл'],
  ['up', 'вверх верх', 'угор вгор верх'],
  ['down', 'вниз низ', 'униз вниз низ'],
] as const

const normalizeLocal = (word: string) => word.replaceAll('ё', 'е').replace(/[’ʼ']/g, '')
const localizedWords = {
  ru: LOCAL_WORDS.flatMap(([en, ru]) => ru.split(' ').map((stem) => [normalizeLocal(stem), en] as const)),
  uk: LOCAL_WORDS.flatMap(([en, , uk]) => uk.split(' ').map((stem) => [normalizeLocal(stem), en] as const)),
}

function keywords(word: string, lang: Lang): string[] {
  if ((lang !== 'ru' && lang !== 'uk') || !/\p{Script=Cyrillic}/u.test(word)) return [word]
  const input = normalizeLocal(word)
  const matches = localizedWords[lang].filter(([stem]) => input.startsWith(stem))
  const longest = Math.max(0, ...matches.map(([stem]) => stem.length))
  const closest = longest ? matches.filter(([stem]) => stem.length === longest)
    : localizedWords[lang].filter(([stem]) => input.length >= 3 && stem.startsWith(input))
  return [...new Set(closest.flatMap(([, en]) => en.split(' ')))]
}

/** The icon's current name, for its own name or an older one; undefined for a name Lucide does not know. */
export const lucideName = (name: string): string | undefined => (ICONS.has(name) ? name : LUCIDE_ALIASES[name])
export const knownIcon = (name: string) => lucideName(name) !== undefined

/** How many icons the picker shows at once: a search narrows the rest. */
export const ICONS_SHOWN = 120

/**
 * Icons whose name or alias matches every keyword, including translated Russian and Ukrainian words.
 * The exact name comes first, then names that begin with the first keyword, then the rest by name.
 */
export function findIcons(query: string, limit = ICONS_SHOWN, lang: Lang = 'en'): { names: string[]; total: number } {
  const words = query.toLowerCase().split(/[\s,_-]+/).filter(Boolean).map((word) => keywords(word, lang))
  if (!words.length) return { names: [], total: 0 }
  const whole = words.map(([first]) => first).join('-')
  const rank = (n: string) => (n === whole || lucideName(whole) === n ? 0 : words[0].some((x) => n.startsWith(x)) ? 1 : words[0].some((x) => n.split('-').some((p) => p.startsWith(x))) ? 2 : 3)
  const found = LUCIDE_ICONS.filter((n) => { const w = WORDS.get(n)!; return words.every((alternatives) => alternatives.some((x) => w.includes(x))) })
  const sorted = found.map((n) => [rank(n), n] as const).sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : 1)).map(([, n]) => n)
  return { names: sorted.slice(0, limit), total: found.length }
}

/**
 * `findIcons` in the interface language and, when that finds nothing, in Russian: someone typing a Russian word into an
 * English interface (or the other way round) still gets icons.
 */
export function findIconsAnyLang(query: string, lang: Lang = 'en', limit = ICONS_SHOWN): { names: string[]; total: number } {
  const first = findIcons(query, limit, lang)
  if (first.total || lang === 'ru') return first
  return findIcons(query, limit, 'ru')
}
