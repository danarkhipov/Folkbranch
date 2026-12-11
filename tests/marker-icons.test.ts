// The icon of a genogram marker of the archive's own: any Lucide icon by name, or a small PNG, SVG or WebP an editor
// uploads. The upload is checked on the way in, kept in history and undo, and never handed to someone who may not
// see the kind. Invented data only.
import { beforeAll, describe, expect, it } from 'vitest'
import type { Actor } from '../lib/ops/core'
import { checkMarkerImage, isImageIcon, MARKER_IMAGE_MAX } from '../lib/marker-image'
import { findIcons, findIconsAnyLang, knownIcon, lucideName } from '../lib/icon-search'
import { LUCIDE_ICONS } from '../lib/lucide-icons'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const editor: Actor = { userId: 'e', name: 'Editor', role: 'editor', personId: null }
const reader: Actor = { userId: 'r', name: 'Reader', role: 'reader', personId: null }
const guest: Actor = { userId: 'share:g', name: 'Guest', role: 'reader', personId: null, guest: { viewId: null, only: null } }

const b64 = (s: string | Uint8Array) => Buffer.from(s).toString('base64')
const url = (type: string, body: string | Uint8Array) => `data:${type};base64,${b64(body)}`
const PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='
const PNG = `data:image/png;base64,${PNG_B64}`
const PNG_BYTES = Buffer.from(PNG_B64, 'base64')
const WEBP = url('image/webp', Buffer.concat([Buffer.from('RIFF'), Buffer.from([26, 0, 0, 0]), Buffer.from('WEBPVP8L'), Buffer.from([13, 0, 0, 0, 0x2f, 0, 0, 0, 0, 0, 0, 0])]))
const DRAWING = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#b45309"/></svg>'
const SVG = url('image/svg+xml', `<?xml version="1.0" encoding="UTF-8"?>\n<!-- a bee -->\n${DRAWING}\n`)

describe('an uploaded icon', () => {
  it('is taken as a PNG, an SVG drawing or a WebP whose bytes are what the header says', () => {
    expect(checkMarkerImage(PNG)).toMatchObject({ ok: true, type: 'image/png' })
    expect(checkMarkerImage(SVG)).toMatchObject({ ok: true, type: 'image/svg+xml' })
    expect(checkMarkerImage(WEBP)).toMatchObject({ ok: true, type: 'image/webp' })
    expect(isImageIcon(PNG)).toBe(true)
    expect(isImageIcon('flower-2')).toBe(false)
  })
  it('is judged at once even when a file is built to make a pattern backtrack, and still takes comments after the closing tag', () => {
    const crafted = (n: number) => `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg"><circle r="5"/>${'</svg><!--'.repeat(n)}`).toString('base64')}`
    const t = performance.now()
    checkMarkerImage(crafted(5000))
    expect(performance.now() - t).toBeLessThan(500)
    const withComments = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><circle r="5"/></svg> <!-- a --> <!-- b -->').toString('base64')}`
    expect(checkMarkerImage(withComments)).toMatchObject({ ok: true })
  })
  it('is refused when an SVG holds anything that could run: a script, a handler, a spelled-out scheme, a document inside', () => {
    const hostile = [
      `<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`,
      `<svg/onload=alert(1)>`,
      `<svg xmlns="http://www.w3.org/2000/svg"><circle r="5" onclick="alert(1)"/></svg>`,
      `<svg xmlns="http://www.w3.org/2000/svg"><a href="&#106;avascript:alert(1)"><circle r="5"/></a></svg>`,
      `<svg xmlns="http://www.w3.org/2000/svg"><a href="java&#x0A;script:alert(1)"><circle r="5"/></a></svg>`,
      `<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><iframe src="x"/></foreignObject></svg>`,
      `<!DOCTYPE svg [<!ENTITY x "y">]><svg xmlns="http://www.w3.org/2000/svg">&x;</svg>`,
      `<svg xmlns="http://www.w3.org/2000/svg"><image href="data:text/html;base64,PHNjcmlwdD4="/></svg>`,
      `<html><body><script>alert(1)</script></body></html>`,
    ]
    for (const text of hostile) expect(checkMarkerImage(url('image/svg+xml', text)), text).toEqual({ ok: false, reason: 'content' })
  })
  it('is refused over 64 KB', () => {
    const big = Buffer.concat([PNG_BYTES, Buffer.alloc(MARKER_IMAGE_MAX)])
    expect(checkMarkerImage(url('image/png', big))).toEqual({ ok: false, reason: 'size' })
    const padded = url('image/svg+xml', DRAWING.replace('<circle', `<!--${'x'.repeat(MARKER_IMAGE_MAX)}--><circle`))
    expect(checkMarkerImage(padded).ok).toBe(false)
  })
  it('is refused when the header names another type, or the bytes are not the type it names', () => {
    expect(checkMarkerImage(`data:image/svg+xml;base64,${PNG_B64}`)).toEqual({ ok: false, reason: 'content' })
    expect(checkMarkerImage(url('image/png', DRAWING))).toEqual({ ok: false, reason: 'content' })
    expect(checkMarkerImage(url('image/webp', PNG_BYTES))).toEqual({ ok: false, reason: 'content' })
    expect(checkMarkerImage(`data:image/gif;base64,${PNG_B64}`)).toEqual({ ok: false, reason: 'type' })
    expect(checkMarkerImage(url('text/html', '<svg/>'))).toEqual({ ok: false, reason: 'type' })
    expect(checkMarkerImage(`data:image/svg+xml,${encodeURIComponent(DRAWING)}`)).toEqual({ ok: false, reason: 'type' })
    expect(checkMarkerImage('data:image/png;base64,not base64!')).toEqual({ ok: false, reason: 'content' })
  })
})

describe('finding a Lucide icon', () => {
  it('knows every icon and its older names, and finds them by parts of the name', () => {
    expect(knownIcon('flower-2')).toBe(true)
    expect(lucideName('home')).toBe('house')
    expect(knownIcon('no-such-icon')).toBe(false)
    const { names, total } = findIcons('arrow up')
    expect(names.every((n) => n.includes('arrow') && n.includes('up'))).toBe(true)
    expect(total).toBeGreaterThan(10)
    expect(findIcons('home').names[0]).toBe('house')
    expect(findIcons('a', 120).names).toHaveLength(120)
    expect(findIcons('qqqzz')).toEqual({ names: [], total: 0 })
  })
  it('lists only icons lucide-react can load', async () => {
    const { dynamicIconImports } = await import('lucide-react/dynamic')
    expect(LUCIDE_ICONS.filter((n) => !(n in dynamicIconImports))).toEqual([])
  })
  it('finds localized icon names while keeping English and allowing mixed queries', () => {
    expect(findIcons('дом', 1, 'ru').names).toEqual(['house'])
    // A Russian word typed into an English interface still finds it; an English one in a Russian interface too.
    expect(findIconsAnyLang('дом', 'en', 1).names).toEqual(['house'])
    expect(findIconsAnyLang('house', 'ru', 1).names).toEqual(['house'])
    expect(findIconsAnyLang('qqqzz', 'en')).toEqual({ names: [], total: 0 })
    expect(findIcons('САМОЛЁТА', 1, 'ru').names).toEqual(['plane'])
    expect(findIcons('будинком', 1, 'uk').names).toEqual(['house'])
    expect(findIcons('кни', 1, 'uk').names).toEqual(['book'])
    expect(findIcons('книга open', 1, 'ru').names).toEqual(['book-open'])
    expect(findIcons('home', 1, 'uk').names).toEqual(['house'])
    expect(findIcons('невідомень', 1, 'uk').names).toEqual([])
  })
})

describe("a marker of the archive's own with its own icon", () => {
  let genogram: typeof import('../lib/ops/genogram')
  let core: typeof import('../lib/ops/core')
  let settings: typeof import('../lib/ops/settings')
  let TOOLS: typeof import('../lib/ops/tools').TOOLS
  let own = ''
  const row = (a: Actor = owner) => genogram.listMarkerKinds(a).find((k) => k.id === own)
  const listMarkers = async (a: Actor) => JSON.stringify(await TOOLS.find((t) => t.name === 'list_markers')!.run(a, {}))
  beforeAll(async () => {
    genogram = await import('../lib/ops/genogram')
    core = await import('../lib/ops/core')
    settings = await import('../lib/ops/settings')
    TOOLS = (await import('../lib/ops/tools')).TOOLS
  })

  it('takes any Lucide icon, not only the suggested ones, and refuses a name Lucide does not know', () => {
    own = genogram.saveMarkerKind(editor, null, { label: 'Beekeeper', description: 'Kept hives', icon: 'hexagon' }).id
    expect(row()).toMatchObject({ icon: 'hexagon', image: null })
    expect(() => genogram.saveMarkerKind(editor, own, { icon: 'no-such-icon' })).toThrow(/unknown icon/)
    expect(() => genogram.saveMarkerKind(editor, null, { label: 'X', icon: '<script>' })).toThrow(/unknown icon/)
  })
  it('keeps the fields a change leaves out', () => {
    genogram.saveMarkerKind(editor, own, { color: 'moss' })
    expect(row()).toMatchObject({ label: 'Beekeeper', description: 'Kept hives', icon: 'hexagon', color: 'moss', sensitive: true })
  })
  it('stores an uploaded icon, which is drawn instead of the name, and refuses a hostile, wrong or oversized file', async () => {
    const { markerKinds } = await import('../lib/genogram')
    genogram.saveMarkerKind(editor, own, { image: SVG })
    expect(row()).toMatchObject({ icon: 'hexagon', image: SVG })
    const kind = markerKinds(genogram.listMarkerKinds(owner)).find((k) => k.id === own)!
    expect(kind).toMatchObject({ icon: SVG, iconName: 'hexagon' })
    expect(() => genogram.saveMarkerKind(editor, own, { image: url('image/svg+xml', '<svg/onload=alert(1)>') })).toThrow(/not a usable/)
    expect(() => genogram.saveMarkerKind(editor, own, { image: url('image/png', Buffer.concat([PNG_BYTES, Buffer.alloc(MARKER_IMAGE_MAX)])) })).toThrow(/64 KB/)
    expect(() => genogram.saveMarkerKind(editor, own, { image: `data:image/svg+xml;base64,${PNG_B64}` })).toThrow(/not a usable/)
    expect(() => genogram.saveMarkerKind(editor, own, { image: `data:image/gif;base64,${PNG_B64}` })).toThrow(/PNG, SVG or WebP/)
    expect(() => genogram.saveMarkerKind(reader, own, { image: PNG })).toThrow()
    expect(row()?.image).toBe(SVG)
  })
  it('goes into the history, and an undo puts back the icon and the upload it had', () => {
    genogram.saveMarkerKind(editor, own, { icon: 'flower-2', image: PNG })
    expect(row()).toMatchObject({ icon: 'flower-2', image: PNG })
    core.undo(owner, settings.listHistory(owner, 1)[0].id, 'Undo')
    expect(row()).toMatchObject({ icon: 'hexagon', image: SVG })
    // Taking the upload away is a change of its own, undone the same way.
    genogram.saveMarkerKind(editor, own, { image: null })
    expect(row()?.image).toBeNull()
    core.undo(owner, settings.listHistory(owner, 1)[0].id, 'Undo')
    expect(row()?.image).toBe(SVG)
  })
  it('is never sent to a reader, a view link or an agent while the kind is sensitive', async () => {
    for (const a of [reader, guest]) {
      expect(JSON.stringify(genogram.listMarkerKinds(a))).not.toContain('data:image')
      expect(await listMarkers(a)).not.toMatch(/Beekeeper|data:image|hasImage/)
    }
    const assistant: Actor = { ...editor, assistant: true }
    for (const a of [editor, assistant]) {
      const listed = await listMarkers(a)
      // An agent learns that the kind has its own picture, never the picture.
      expect(JSON.parse(listed).find((k: { id: string }) => k.id === own)).toMatchObject({ label: 'Beekeeper', hasImage: true })
      expect(listed).not.toContain('data:image')
    }
  })
  it('reaches readers with the kind once the kind is open to them, but never an agent', async () => {
    genogram.saveMarkerKind(editor, own, { sensitive: false })
    expect(row(reader)?.image).toBe(SVG)
    expect(await listMarkers(reader)).not.toContain('data:image')
    genogram.saveMarkerKind(editor, own, { sensitive: true })
    expect(row(reader)).toBeUndefined()
  })
})
