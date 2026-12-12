// The one icon vocabulary of the app: Lucide. A page's icon is stored as `lucide:<name>` (kebab-case Lucide name; the prefix
// is the format's version, so a later set would get its own prefix and this one would keep reading). Older archives and
// older clients stored one emoji, or nothing: `normalizeIcon` turns whatever it is given into the stored form, so old data
// shows correctly before any write, and an emoji arriving from an API, an agent or an old import never reaches the screen.
import { lucideName } from './icon-search'

export const ICON_PREFIX = 'lucide:'
/** A page with no icon of its own, and what anything unreadable becomes. */
export const DEFAULT_PAGE_ICON = 'file-text'
/** The icon of a person's biography page. */
export const BIOGRAPHY_ICON = 'spool'

/** Icons the page picker offers before a search, suited to a family archive. Any other Lucide icon can be found by search. */
export const PAGE_ICON_CHOICES: readonly string[] = (
  'file-text scroll-text scroll book-open book notebook notebook-pen library newspaper mail mails stamp feather pen signature quote ' +
  'spool scissors shirt sofa armchair bed lamp lightbulb ' +
  'medal award trophy flag swords shield bomb skull crown gavel scale landmark castle ' +
  'graduation-cap school briefcase factory store warehouse building hotel hammer wrench pickaxe axe shovel drill ruler hard-hat construction bolt cog settings ' +
  'house heart heart-handshake heart-pulse baby users user-round hand-heart handshake cake gift party-popper gem ' +
  'church cross flower flower-2 sprout leaf trees tree-pine wheat apple cherry grape carrot milk egg tractor fence ' +
  'plane ship sailboat anchor train-front tram-front bus car truck bike rocket luggage backpack tent compass globe map map-pin route signpost footprints ' +
  'camera image images video film eighth-note guitar drum mic palette paintbrush ' +
  'stethoscope pill syringe hospital ambulance brain glasses thermometer flask-conical microscope dna atom ' +
  'utensils soup cooking-pot coffee wine beer sandwich pizza ' +
  'dog cat rabbit fish bird bug paw-print turtle ' +
  'calendar calendar-days clock hourglass bell star sun moon cloud snowflake umbrella mountain waves-horizontal droplet flame ' +
  'package box archive folder folder-open key lock vault phone radio tv laptop printer paperclip tag bookmark receipt calculator ' +
  'shopping-cart shopping-bag wallet coins banknote piggy-bank badge-check id-card file-badge clipboard-list ticket puzzle dices gamepad-2 ' +
  'accessibility bone footprints toy-brick blocks lamp-desk'
).split(' ').filter((n, i, all) => all.indexOf(n) === i)

// Emoji (without variation selectors, skin tones and joiners) to the nearest Lucide icon. Everything else becomes the default.
const EMOJI_RAW: Record<string, string> = {
  '📖': 'book-open', '📚': 'library', '📕': 'book', '📗': 'book', '📘': 'book', '📙': 'book', '📓': 'notebook', '📔': 'notebook', '📒': 'notebook', '📝': 'notebook-pen',
  '✉': 'mail', '📧': 'mail', '📨': 'mail', '📩': 'mail', '📮': 'mails', '📬': 'mails', '📭': 'mails', '📜': 'scroll-text', '📃': 'scroll', '📄': 'file-text', '📑': 'file-text', '📰': 'newspaper', '🗞': 'newspaper',
  '🏠': 'house', '🏡': 'house', '🏘': 'house', '🏚': 'house', '🛖': 'house', '📷': 'camera', '📸': 'camera', '🖼': 'image', '🎞': 'film', '🎥': 'video', '🎬': 'film', '📹': 'video',
  '🎓': 'graduation-cap', '🏫': 'school', '🎒': 'backpack', '🧳': 'luggage', '💼': 'briefcase', '🎖': 'medal', '🏅': 'medal', '🥇': 'medal', '🥈': 'medal', '🥉': 'medal', '🏆': 'trophy', '🏁': 'flag', '🚩': 'flag', '🏴': 'flag', '🏳': 'flag', '🎌': 'flag',
  '⚓': 'anchor', '⛵': 'sailboat', '🚢': 'ship', '🛳': 'ship', '⛴': 'ship', '🚤': 'ship', '🌾': 'wheat', '🌽': 'wheat', '🛠': 'wrench', '🔧': 'wrench', '🔨': 'hammer', '⚒': 'hammer', '🪓': 'axe', '⛏': 'pickaxe', '🪚': 'hammer', '🔩': 'bolt', '⚙': 'cog', '🛞': 'cog', '🪛': 'wrench', '🧰': 'wrench',
  '❤': 'heart', '💗': 'heart', '💖': 'heart', '💕': 'heart', '💓': 'heart', '💛': 'heart', '💚': 'heart', '💙': 'heart', '💜': 'heart', '🧡': 'heart', '🖤': 'heart', '🤍': 'heart', '💔': 'heart-crack', '💍': 'gem', '💒': 'church', '💎': 'gem',
  '🗺': 'map', '🌍': 'globe', '🌎': 'globe', '🌏': 'globe', '🧭': 'compass', '📍': 'map-pin', '📌': 'map-pin', '🧵': 'spool', '🪡': 'spool', '🧶': 'spool', '✂': 'scissors', '🧺': 'shirt', '👕': 'shirt', '👗': 'shirt', '👔': 'shirt', '🎩': 'crown', '👑': 'crown',
  '🪵': 'trees', '🌲': 'tree-pine', '🌳': 'trees', '🌴': 'tree-palm', '🌱': 'sprout', '🌿': 'leaf', '🍀': 'leaf', '🍂': 'leaf', '🍁': 'leaf', '🌼': 'flower', '🌸': 'flower', '🌹': 'flower-2', '🌷': 'flower-2', '🌻': 'flower', '💐': 'flower-2',
  '🪑': 'armchair', '🛋': 'sofa', '🛏': 'bed', '🧾': 'receipt', '🧮': 'calculator', '🧪': 'flask-conical', '⚗': 'flask-conical', '🔬': 'microscope', '🧬': 'dna', '⚛': 'atom', '🩺': 'stethoscope', '💊': 'pill', '💉': 'syringe', '🏥': 'hospital', '🚑': 'ambulance', '🩹': 'bandage', '🌡': 'thermometer', '🧠': 'brain', '🦴': 'bone', '👓': 'glasses', '🕶': 'glasses',
  '🏭': 'factory', '🏪': 'store', '🏬': 'store', '🏦': 'landmark', '🏛': 'landmark', '🏰': 'castle', '🏯': 'castle', '⛪': 'church', '🕍': 'church', '🕌': 'church', '⛩': 'landmark', '✝': 'cross', '☦': 'cross', '⚰': 'cross', '🪦': 'cross', '🕯': 'flame', '🔥': 'flame', '🕊': 'bird', '🐦': 'bird', '🦅': 'bird',
  '⚡': 'zap', '🔑': 'key', '🗝': 'key', '🔒': 'lock', '🔓': 'lock', '📦': 'package', '📎': 'paperclip', '🖇': 'paperclip', '📞': 'phone', '☎': 'phone', '📱': 'phone', '📻': 'radio', '📺': 'tv', '💻': 'laptop', '⌨': 'laptop', '🖨': 'printer', '🖥': 'laptop',
  '🛒': 'shopping-cart', '🛍': 'shopping-bag', '💰': 'coins', '💵': 'banknote', '💴': 'banknote', '💶': 'banknote', '💷': 'banknote', '🪙': 'coins', '💳': 'wallet', '👛': 'wallet', '🎫': 'ticket', '🎟': 'ticket',
  '🤝': 'handshake', '👪': 'users', '👨': 'user-round', '👩': 'user-round', '🧑': 'user-round', '👴': 'user-round', '👵': 'user-round', '👶': 'baby', '🧒': 'baby', '👦': 'baby', '👧': 'baby', '🍼': 'baby', '🧸': 'toy-brick', '🎲': 'dices', '🧩': 'puzzle', '🎮': 'gamepad-2', '🪁': 'toy-brick',
  '🍎': 'apple', '🍏': 'apple', '🍒': 'cherry', '🍇': 'grape', '🥕': 'carrot', '🥛': 'milk', '🥚': 'egg', '🍲': 'soup', '🍜': 'soup', '🥘': 'cooking-pot', '🍳': 'cooking-pot', '🍽': 'utensils', '🍴': 'utensils', '☕': 'coffee', '🍷': 'wine', '🍺': 'beer', '🍕': 'pizza', '🥪': 'sandwich', '🍞': 'wheat', '🥖': 'wheat', '🎂': 'cake', '🍰': 'cake', '🎁': 'gift', '🎉': 'party-popper', '🎊': 'party-popper',
  '🚉': 'train-front', '🚂': 'train-front', '🚆': 'train-front', '🚇': 'train-front', '🚊': 'tram-front', '🚌': 'bus', '🚗': 'car', '🚙': 'car', '🚚': 'truck', '🚜': 'tractor', '🚲': 'bike', '✈': 'plane', '🛩': 'plane', '🚀': 'rocket', '⛺': 'tent', '🏕': 'tent', '⛰': 'mountain', '🏔': 'mountain', '🌊': 'waves-horizontal', '💧': 'droplet',
  '🎼': 'eighth-note', '🎵': 'eighth-note', '🎶': 'eighth-note', '🎸': 'guitar', '🥁': 'drum', '🎤': 'mic', '🎨': 'palette', '🖌': 'paintbrush', '🖋': 'pen', '🖊': 'pen', '✒': 'pen', '✏': 'pen', '🪶': 'feather', '✍': 'signature', '⚖': 'scale', '⚔': 'swords', '🗡': 'swords', '🛡': 'shield', '💣': 'bomb', '💀': 'skull', '☠': 'skull', '🪖': 'shield',
  '🐶': 'dog', '🐕': 'dog', '🐱': 'cat', '🐈': 'cat', '🐰': 'rabbit', '🐇': 'rabbit', '🐟': 'fish', '🎣': 'fish', '🐾': 'paw-print', '🐢': 'turtle', '🐛': 'bug', '🐴': 'paw-print', '🐎': 'paw-print', '🐄': 'paw-print', '🐖': 'paw-print',
  '📅': 'calendar', '📆': 'calendar-days', '🕰': 'clock', '⏰': 'clock', '🕐': 'clock', '⌛': 'hourglass', '⏳': 'hourglass', '🔔': 'bell', '⭐': 'star', '🌟': 'star', '✨': 'sparkles', '☀': 'sun', '🌙': 'moon', '☁': 'cloud', '❄': 'snowflake', '☂': 'umbrella', '🌈': 'sun',
  '🏺': 'landmark', '🎻': 'guitar', '🎹': 'eighth-note', '🚁': 'plane', '🛶': 'sailboat', '🐑': 'paw-print', '🐓': 'bird', '🥔': 'carrot', '🧅': 'carrot', '🧀': 'milk', '🔭': 'microscope', '📐': 'ruler', '📏': 'ruler', '⚽': 'trophy', '🎯': 'trophy', '🏇': 'paw-print', '🧣': 'shirt', '🧤': 'shirt', '👞': 'footprints', '👢': 'footprints', '👣': 'footprints', '🪞': 'sparkles', '🛤': 'train-front', '🗼': 'landmark', '🗽': 'landmark', '🏢': 'building', '🏨': 'hotel', '🏤': 'mail', '🏣': 'mail',
  '📁': 'folder', '📂': 'folder-open', '🗂': 'folder', '🗄': 'archive', '📋': 'clipboard-list', '🏷': 'tag', '🔖': 'bookmark', '🪪': 'id-card', '✅': 'badge-check', '✔': 'badge-check', '☑': 'badge-check', '♿': 'accessibility', '🏗': 'construction', '⛑': 'hard-hat', '👷': 'hard-hat', '🧱': 'blocks', '🗑': 'file-text',
}
// Several people in one emoji (family, couple, group) and flags.
const strip = (s: string) => s.replace(/[\uFE0E\uFE0F\u{1F3FB}-\u{1F3FF}]/gu, '')
const EMOJI: Record<string, string> = Object.fromEntries(Object.entries(EMOJI_RAW).map(([k, v]) => [strip(k), v]))
const GROUPS = new Set(['👨‍👩‍👧', '👨‍👩‍👧‍👦', '👨‍👩‍👦', '👩‍👩‍👧', '👨‍👨‍👧', '👩‍❤️‍👨', '👩‍❤‍👨', '💑', '👭', '👬', '👫', '👥', '👤'].map(strip))

const CHOICE = new Set(PAGE_ICON_CHOICES)

/** `lucide:name` for a Lucide name (or an older name of one), undefined for a name Lucide does not know. */
const stored = (name: string) => {
  const known = lucideName(name.trim().toLowerCase())
  return known ? ICON_PREFIX + known : undefined
}


/** The Lucide name an emoji stands for: the whole sequence first, then its first symbol; undefined for text that is not an emoji. */
export function emojiToLucide(value: string): string | undefined {
  const s = strip(value.trim())
  if (!s || s.length > 32 || !/\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3/u.test(s)) return undefined
  if (GROUPS.has(s)) return 'users'
  if (EMOJI[s]) return EMOJI[s]
  const first = [...s.replace(/\u200D/gu, '')][0]
  return EMOJI[first] ?? (/\p{Regional_Indicator}/u.test(first) ? 'flag' : DEFAULT_PAGE_ICON)
}

/**
 * What to store and show for any icon value: `lucide:name` for a Lucide icon (with or without the prefix), the mapped
 * icon for a legacy emoji, the default for anything else, and '' (no icon of its own) for nothing.
 */
export function normalizeIcon(value: unknown): string {
  if (typeof value !== 'string') return ''
  const v = value.trim()
  if (!v) return ''
  if (v.length > 64) return ICON_PREFIX + DEFAULT_PAGE_ICON
  if (v.toLowerCase().startsWith(ICON_PREFIX)) return stored(v.slice(ICON_PREFIX.length)) ?? ICON_PREFIX + DEFAULT_PAGE_ICON
  const bare = /^[a-z][a-z0-9-]*$/i.test(v) ? stored(v) : undefined
  if (bare) return bare
  return ICON_PREFIX + (emojiToLucide(v) ?? DEFAULT_PAGE_ICON)
}

/** The Lucide name to draw for a stored icon value; the default for none. */
export const iconName = (value: unknown): string => normalizeIcon(value).slice(ICON_PREFIX.length) || DEFAULT_PAGE_ICON

/** The stored form of a Lucide name chosen in the picker. */
export const iconValue = (name: string): string => ICON_PREFIX + name

/** True for a name the picker offers without a search. */
export const isChoice = (name: string) => CHOICE.has(name)

/** Every Lucide name the emoji table can answer with (a test checks that each exists in the installed Lucide). */
export const emojiTargets = (): string[] => [...new Set(Object.values(EMOJI))]

/** True when a stored value is already exactly what `normalizeIcon` would write: nothing to convert. */
export const isStoredIcon = (value: unknown): boolean => typeof value === 'string' && normalizeIcon(value) === value

/** True when `normalizeIcon` had to guess: the value is not a Lucide name, nor an emoji the table knows, so it became the default. */
export function iconFellBack(value: unknown): boolean {
  if (typeof value !== 'string') return false
  const v = value.trim()
  if (!v) return false
  if (v.length > 64) return true
  if (v.toLowerCase().startsWith(ICON_PREFIX)) return !stored(v.slice(ICON_PREFIX.length))
  if (/^[a-z][a-z0-9-]*$/i.test(v) && stored(v)) return false
  const s = strip(v)
  if (!s || s.length > 32 || !/\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3/u.test(s)) return true
  if (GROUPS.has(s) || EMOJI[s]) return false
  const first = [...s.replace(/\u200D/gu, '')][0]
  return !(EMOJI[first] || /\p{Regional_Indicator}/u.test(first))
}
