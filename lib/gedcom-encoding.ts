// The text of a family file, whatever program wrote it: UTF-8, UTF-16, the Windows code pages older Russian and Western
// programs use, and ANSEL (GEDCOM's own). Pure and the same in the browser and on the server. When the bytes do not
// settle it, `sure` is false and the person chooses: names are never garbled without saying so.

export const TEXT_ENCODINGS = ['utf-8', 'utf-16le', 'utf-16be', 'windows-1251', 'windows-1252', 'windows-1250', 'koi8-r', 'ibm866', 'ansel'] as const
export type TextEncoding = (typeof TEXT_ENCODINGS)[number]
export interface Decoded { text: string; encoding: TextEncoding; sure: boolean }

export const isTextEncoding = (v: unknown): v is TextEncoding => TEXT_ENCODINGS.includes(v as TextEncoding)

// ── ANSEL (ANSI Z39.47, with the letters GEDCOM adds) ────────────────────────────────────────────────

const ANSEL: Record<number, string> = {
  0xa1: 'Ł', 0xa2: 'Ø', 0xa3: 'Đ', 0xa4: 'Þ', 0xa5: 'Æ', 0xa6: 'Œ', 0xa7: 'ʹ', 0xa8: '·', 0xa9: '♭', 0xaa: '®', 0xab: '±', 0xac: 'Ơ', 0xad: 'Ư', 0xae: 'ʼ',
  0xb0: 'ʻ', 0xb1: 'ł', 0xb2: 'ø', 0xb3: 'đ', 0xb4: 'þ', 0xb5: 'æ', 0xb6: 'œ', 0xb7: 'ʺ', 0xb8: 'ı', 0xb9: '£', 0xba: 'ð', 0xbc: 'ơ', 0xbd: 'ư', 0xbe: '□', 0xbf: '■',
  0xc0: '°', 0xc1: 'ℓ', 0xc2: '℗', 0xc3: '©', 0xc4: '♯', 0xc5: '¿', 0xc6: '¡', 0xc7: 'ß', 0xc8: '€', 0xcd: 'e', 0xce: 'o', 0xcf: 'ß',
}
/** Marks that ANSEL writes before the letter they belong to; Unicode writes them after it. */
const ANSEL_MARKS: Record<number, string> = {
  0xe0: '̉', 0xe1: '̀', 0xe2: '́', 0xe3: '̂', 0xe4: '̃', 0xe5: '̄', 0xe6: '̆', 0xe7: '̇', 0xe8: '̈', 0xe9: '̌', 0xea: '̊',
  0xeb: '︠', 0xec: '︡', 0xed: '̕', 0xee: '̋', 0xef: '̐', 0xf0: '̧', 0xf1: '̨', 0xf2: '̣', 0xf3: '̤', 0xf4: '̥',
  0xf5: '̳', 0xf6: '̲', 0xf7: '̦', 0xf8: '̜', 0xf9: '̮', 0xfa: '︢', 0xfb: '︣', 0xfe: '̓',
}
const isLetter = (b: number) => (b >= 0x41 && b <= 0x5a) || (b >= 0x61 && b <= 0x7a)

/** `bad` counts bytes ANSEL has no reading for, and marks with no letter after them. */
function ansel(bytes: Uint8Array) {
  const out: string[] = []
  let marks = '', bad = 0, high = 0, plain = 0
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i]
    if (b < 0x80) continue
    out.push(latin(bytes, plain, i))
    plain = i + 1
    high++
    const mark = ANSEL_MARKS[b]
    if (mark) {
      marks += mark
      const next = bytes[i + 1] ?? 0
      if (ANSEL_MARKS[next]) continue
      if (isLetter(next) || (next >= 0xa1 && next <= 0xbd)) {
        out.push((ANSEL[next] ?? String.fromCharCode(next)) + marks)
        i++
        plain = i + 1
      } else { bad++; out.push(marks) }
      marks = ''
    } else {
      if (!ANSEL[b]) bad++
      out.push(ANSEL[b] ?? '�')
    }
  }
  out.push(latin(bytes, plain, bytes.length))
  return { text: out.join('').normalize('NFC'), bad, high }
}
/** A run of ASCII bytes. */
const ascii = new TextDecoder('utf-8')
const latin = (bytes: Uint8Array, from: number, to: number) => (to > from ? ascii.decode(bytes.subarray(from, to)) : '')

// ── Guessing a one-byte code page ────────────────────────────────────────────────────────────────────

/** Ą ł Ż and their like in windows-1250 are signs in windows-1252: one right after a Latin letter is a Polish word. */
const POLISH = new Set([0xa3, 0xa5, 0xaf, 0xb3, 0xb9, 0xbf])

/**
 * Cyrillic words are runs of bytes above 0xC0; Western words have such a byte alone among ASCII letters. `sure` only
 * when one reading clearly wins.
 */
function guess(bytes: Uint8Array): Decoded {
  let cyrillic = 0, western = 0, polish = 0, dos = 0, high = 0, upper = 0, lower = 0
  const highLetter = (b: number) => b >= 0xc0 || b === 0xa8 || b === 0xb8
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i]
    if (b < 0x80) continue
    high++
    const before = bytes[i - 1] ?? 0, after = bytes[i + 1] ?? 0
    if (b <= 0xaf && (highLetter(after) || (after >= 0x80 && after <= 0xaf))) dos++
    if (POLISH.has(b) && isLetter(before)) polish++
    if (!highLetter(b)) continue
    if (b >= 0xe0) lower++
    else if (b >= 0xc0) upper++
    if (isLetter(before) || isLetter(after)) western++
    else if (highLetter(before) || highLetter(after)) cyrillic++
  }
  const read = (encoding: TextEncoding, sure: boolean): Decoded => ({ text: decodeAs(bytes, encoding), encoding, sure })
  // DOS Cyrillic keeps most of its letters below 0xB0.
  if (dos > high / 3 && dos >= 4) return read('ibm866', false)
  // KOI8-R read as windows-1251 comes out mostly in capitals: ask.
  if (cyrillic >= western * 4 && cyrillic >= 4) return read('windows-1251', upper <= lower)
  if (western >= cyrillic * 4 && western >= 1) return read('windows-1252', !polish)
  return read(cyrillic > western ? 'windows-1251' : 'windows-1252', false)
}

// ── Reading ──────────────────────────────────────────────────────────────────────────────────────────

function decodeAs(bytes: Uint8Array, encoding: TextEncoding) {
  return encoding === 'ansel' ? ansel(bytes).text : new TextDecoder(encoding).decode(bytes)
}

function utf8(bytes: Uint8Array): string | null {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes) } catch { return null }
}

/** What the GEDCOM header says it is written in ("1 CHAR ANSI"), or ''. */
const declared = (bytes: Uint8Array) => /^\s*1\s+CHAR\s+([^\r\n]+)/m.exec(new TextDecoder('windows-1252').decode(bytes.subarray(0, 4000)))?.[1].trim().toUpperCase() ?? ''

/** `chosen` is what a person picked: it is read that way, with no second guess. */
export function decodeText(bytes: Uint8Array, chosen?: TextEncoding): Decoded {
  const done = (encoding: TextEncoding, sure = true): Decoded => ({ text: decodeAs(bytes, encoding).replace(/^﻿/, ''), encoding, sure })
  if (chosen) return done(chosen)
  const [a, b, c] = bytes
  if (a === 0xff && b === 0xfe) return done('utf-16le')
  if (a === 0xfe && b === 0xff) return done('utf-16be')
  // UTF-16 with no mark: a GEDCOM file starts with "0", an XML one with "<".
  if ((a === 0x30 || a === 0x3c) && b === 0) return done('utf-16le')
  if (a === 0 && (b === 0x30 || b === 0x3c)) return done('utf-16be')
  const clean = utf8(bytes)
  if (clean !== null) return { text: clean.replace(/^﻿/, ''), encoding: 'utf-8', sure: true }
  if (a === 0xef && b === 0xbb && c === 0xbf) return done('utf-8', false)

  const named = declared(bytes)
  if (named === 'ANSEL') {
    const read = ansel(bytes)
    if (!read.bad) return { text: read.text, encoding: 'ansel', sure: true }
    // Many programs say ANSEL and write Windows: when much of it cannot be ANSEL, guess, and ask.
    return read.bad * 4 > read.high ? { ...guess(bytes), sure: false } : { text: read.text, encoding: 'ansel', sure: false }
  }
  // A UTF-8 file with a few broken bytes (a program that cut a letter in two between lines).
  const loose = new TextDecoder('utf-8').decode(bytes)
  const broken = loose.split('�').length - 1
  const whole = loose.match(/[^\x00-\x7f�]/g)?.length ?? 0
  if (whole > broken * 4) return { text: loose.replace(/^﻿/, ''), encoding: 'utf-8', sure: false }

  const exact: TextEncoding | '' = /1251/.test(named) ? 'windows-1251' : /1250/.test(named) ? 'windows-1250' : /1252|8859-1$|LATIN1/.test(named) ? 'windows-1252' : /866/.test(named) ? 'ibm866' : /KOI8/.test(named) ? 'koi8-r' : ''
  const found = guess(bytes)
  if (!exact) return { ...found, text: found.text.replace(/^﻿/, ''), sure: found.sure && !/^(UTF|UNICODE|ASCII|IBM)/.test(named) }
  // A named code page is believed, unless the letters plainly read as the other alphabet.
  const cyrillic = (e: TextEncoding) => e === 'windows-1251' || e === 'ibm866' || e === 'koi8-r'
  return found.sure && cyrillic(found.encoding) !== cyrillic(exact) ? { ...found, sure: false } : done(exact)
}
