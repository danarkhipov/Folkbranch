// Which addresses the text of a page may hold. A browser reads "/\host" and "/<tab>/host" as another site, and drops line
// breaks and tabs inside an address, so an address with any of these is refused whatever it starts with.

const HIDDEN = /[\u0000-\u001f\u007f-\u009f]/
/** One slash and then neither a slash nor a backslash: a path on this site. */
const OWN_PATH = /^\/(?![/\\])/

/** Where a link in the text may lead: the web, a mail address or a place in this archive. */
export function safeLink(raw: string) {
  const url = raw.trim()
  return !HIDDEN.test(url) && (/^(https?|mailto):/i.test(url) || OWN_PATH.test(url))
}

/** Where a picture or a file in the text may come from. A pasted picture may be written into the text itself; a drawing with code in it (SVG) may not. */
export function safeFileUrl(raw: string) {
  const url = raw.trim()
  return !HIDDEN.test(url) && (/^https?:/i.test(url) || /^data:image\/(png|jpe?g|gif|webp);base64,/i.test(url) || OWN_PATH.test(url))
}

type Node = Record<string, unknown>
const isNode = (n: unknown): n is Node => !!n && typeof n === 'object' && !Array.isArray(n)

/** The first address in a page's text that is not allowed, or null. */
export function unsafeAddress(content: unknown): { kind: 'link' | 'url'; value: string } | null {
  if (Array.isArray(content)) {
    for (const n of content) { const bad = unsafeAddress(n); if (bad) return bad }
    return null
  }
  if (!isNode(content)) return null
  if (typeof content.href === 'string' && !safeLink(content.href)) return { kind: 'link', value: content.href }
  const url = isNode(content.props) ? content.props.url : undefined
  if (typeof url === 'string' && url && !safeFileUrl(url)) return { kind: 'url', value: url }
  return unsafeAddress(Object.values(content))
}

/** The same text without the addresses that are not allowed: the words of a link stay, a file block loses its address. */
export function withoutUnsafeAddresses<T>(content: T): T {
  if (Array.isArray(content)) {
    return content.flatMap((n) => (isNode(n) && typeof n.href === 'string' && !safeLink(n.href)
      ? (Array.isArray(n.content) ? withoutUnsafeAddresses(n.content) : [])
      : [withoutUnsafeAddresses(n)])) as T
  }
  if (!isNode(content)) return content
  const out = Object.fromEntries(Object.entries(content).map(([k, v]) => [k, withoutUnsafeAddresses(v)])) as Node
  if (isNode(out.props) && typeof out.props.url === 'string' && out.props.url && !safeFileUrl(out.props.url)) out.props = { ...out.props, url: '' }
  return out as T
}
