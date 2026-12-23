// An icon an editor uploads for a genogram marker of the archive's own: PNG, SVG or WebP, at most 64 KB, kept on the
// kind as a data URL. The browser checks it before sending and the server again before storing; both use this.
// The type the header claims must be the type the bytes are. An SVG is only ever drawn through <img> (and onto a
// canvas from one), where scripts never run; anything script-like in it is refused all the same, so the stored file
// stays harmless wherever it goes next. Pure: no database, no DOM.

export const MARKER_IMAGE_TYPES = ['image/png', 'image/svg+xml', 'image/webp'] as const
export type MarkerImageType = (typeof MARKER_IMAGE_TYPES)[number]
/** The largest file, in bytes. */
export const MARKER_IMAGE_MAX = 64 * 1024
/** The longest data URL such a file makes: base64 is four characters for every three bytes, plus the header. */
export const MARKER_IMAGE_URL_MAX = 'data:image/svg+xml;base64,'.length + Math.ceil(MARKER_IMAGE_MAX / 3) * 4

export type MarkerImageCheck = { ok: true; type: MarkerImageType; bytes: number } | { ok: false; reason: 'type' | 'size' | 'content' }

/** Whether a kind's drawn icon is an uploaded picture rather than a Lucide icon name. */
export const isImageIcon = (icon: string | null | undefined): icon is string => !!icon && icon.startsWith('data:image/')

const HEADER = /^data:(image\/png|image\/svg\+xml|image\/webp);base64,/
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/

function decode(b64: string): Uint8Array | null {
  if (b64.length % 4 || !BASE64.test(b64)) return null
  try {
    const bin = atob(b64)
    const out = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
    return out
  } catch {
    return null
  }
}

const starts = (b: Uint8Array, sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v)
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0))
const isPng = (b: Uint8Array) => starts(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const isWebp = (b: Uint8Array) => b.length >= 16 && starts(b, ascii('RIFF')) && starts(b, ascii('WEBP'), 8)

// What a drawing needs none of: code, documents inside it, entity tricks, and links that run something.
const HOSTILE = [/<script\b/, /<foreignobject\b/, /<(iframe|embed|object|handler|listener|audio|video)\b/, /<!entity\b/, /[\s/"']on[a-z]+\s*=/]
const SCHEMES = ['javascript:', 'vbscript:', 'data:text/html', 'data:application']

/** The text of an SVG, if it is one and holds nothing that could act: an <svg> root after the usual preamble only. */
function safeSvg(b: Uint8Array): boolean {
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(b)
  } catch {
    return false
  }
  const lower = text.toLowerCase()
  // Character references could spell a scheme or a handler; read them before looking.
  const plain = lower.replace(/&#x([0-9a-f]+);?/g, (_, h: string) => String.fromCodePoint(parseInt(h, 16) % 0x110000)).replace(/&#(\d+);?/g, (_, d: string) => String.fromCodePoint(Number(d) % 0x110000))
  if (HOSTILE.some((re) => re.test(plain))) return false
  const squeezed = plain.replace(/[\s\0]+/g, '')
  if (SCHEMES.some((s) => squeezed.includes(s))) return false
  // Before the root: a byte-order mark, an XML declaration, comments, and a doctype with no internal subset.
  let rest = lower.replace(/^\ufeff/, '').trimStart()
  for (;;) {
    const before = rest
    rest = rest.replace(/^<\?xml[^>]*\?>/, '').replace(/^<!--[\s\S]*?-->/, '').replace(/^<!doctype\s+svg[^[>]*>/, '').trimStart()
    if (rest === before) break
  }
  // The closing tag may be followed by comments only. They are taken off from the end one at a time, not matched by a nested
  // pattern, which could backtrack for a very long time on a crafted file.
  let tail = rest.trimEnd()
  while (tail.endsWith('-->')) {
    const open = tail.lastIndexOf('<!--')
    if (open < 0) break
    tail = tail.slice(0, open).trimEnd()
  }
  return /^<svg[\s>/]/.test(rest) && (/<\/svg\s*>$/.test(tail) || /\/>\s*$/.test(rest))
}

/** Checks an uploaded icon given as a data URL: the declared type, the bytes' real type, the size and, for SVG, what it holds. */
export function checkMarkerImage(url: string): MarkerImageCheck {
  if (typeof url !== 'string') return { ok: false, reason: 'type' }
  const head = HEADER.exec(url)
  if (!head) return { ok: false, reason: 'type' }
  if (url.length > MARKER_IMAGE_URL_MAX) return { ok: false, reason: 'size' }
  const bytes = decode(url.slice(head[0].length))
  if (!bytes || !bytes.length) return { ok: false, reason: 'content' }
  if (bytes.length > MARKER_IMAGE_MAX) return { ok: false, reason: 'size' }
  const type = head[1] as MarkerImageType
  const fits = type === 'image/png' ? isPng(bytes) : type === 'image/webp' ? isWebp(bytes) : !isPng(bytes) && !isWebp(bytes) && safeSvg(bytes)
  return fits ? { ok: true, type, bytes: bytes.length } : { ok: false, reason: 'content' }
}
