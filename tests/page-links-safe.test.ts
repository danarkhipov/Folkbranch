// What a page may point at is one rule for every way of writing it, and shared editing keeps the words when it drops an address.
import { eq } from 'drizzle-orm'
import * as Y from 'yjs'
import { describe, expect, it } from 'vitest'
import { getDb, schema } from '../lib/db'
import { type Actor } from '../lib/ops/core'
import * as pages from '../lib/ops/pages'
import * as people from '../lib/ops/people'
import { dispatch } from '../lib/ops/proposals'
import { safeFileUrl, safeLink, withoutUnsafeAddresses } from '../lib/safe-link'
import { applyEdit, fromB64, inspect, join, MAX_EDIT_BYTES, persist } from '../lib/sync-server/doc-store'
import { applyJson, jsonFromDoc } from '../lib/sync-server/page-doc'
import { editor, owner } from './fixture-family'

const link = (href: string, text = 'сюда') => ({ type: 'paragraph', content: [{ type: 'text', text: 'Смотри ', styles: {} }, { type: 'link', href, content: [{ type: 'text', text, styles: {} }] }] })
const para = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text, styles: {} }] })
const page = (content: unknown[] = [para('Начало.')]) => pages.createPage(owner, { personId: people.createPerson(owner, { givenName: 'Ссылочный' }).id, title: 'Жизнь', content }).id
const stored = (id: string) => getDb().select().from(schema.pages).where(eq(schema.pages.id, id)).get()!.content
const BAD = ['javascript:alert(1)', '/\\evil.example', '//evil.example', '/\t/evil.example', 'https://a.example/\nx', 'data:text/html,x', 'vbscript:x']

function browser(pageId: string) {
  const doc = new Y.Doc()
  let epoch = ''
  join(pageId, { id: `b-${pageId}`, userId: 'e', send: (event, data) => {
    const d = data as Record<string, string>
    if (event === 'init') epoch = d.epoch
    if ((event === 'init' || event === 'update') && d.update) Y.applyUpdate(doc, fromB64(d.update), 'server')
  }, close: () => {} }, Y.encodeStateVector(doc))
  return { doc, write: (actor: Actor, blocks: unknown[]) => {
    const before = Y.encodeStateVector(doc)
    applyJson(doc, blocks, 'Жизнь', 'local')
    return applyEdit(actor, pageId, epoch, Y.encodeStateAsUpdate(doc, before), `b-${pageId}`)
  }, epoch: () => epoch }
}

describe('addresses in a page', () => {
  it.each(BAD)('%j is refused', (url) => { expect([safeLink(url), safeFileUrl(url)]).toEqual([false, false]) })
  it.each(['https://a.example/x?y#z', 'mailto:a@example.org', '/api/v1/media/abc/file', '/'])('%j is allowed', (url) => expect(safeLink(url)).toBe(true))
  it('a picture pasted into the text stays, a drawing with code does not', () => {
    expect(safeFileUrl('data:image/png;base64,AAAA')).toBe(true)
    expect(safeFileUrl('data:image/svg+xml;base64,AAAA')).toBe(false)
  })
  it.each(BAD)('a page is neither made nor changed with %j, by any way in', async (url) => {
    const id = page()
    expect(() => pages.updatePage(editor, id, { content: [link(url)] })).toThrow(/not allowed/)
    expect(() => pages.createPage(editor, { personId: people.createPerson(owner, { givenName: 'Х' }).id, content: [{ type: 'image', props: { url } }] })).toThrow(/not allowed/)
    await expect(dispatch(editor, 'update_page', { id, content: [link(url)] })).rejects.toThrow(/not allowed/)
    expect(stored(id)).toContain('Начало.')
  })
  it('only the address goes, the words around and inside it stay', () => {
    expect(withoutUnsafeAddresses([link('/\\evil.example'), { type: 'image', props: { url: 'javascript:x', caption: 'Дом' } }])).toEqual([
      { type: 'paragraph', content: [{ type: 'text', text: 'Смотри ', styles: {} }, { type: 'text', text: 'сюда', styles: {} }] },
      { type: 'image', props: { url: '', caption: 'Дом' } },
    ])
  })
})

describe('shared editing', () => {
  it('saves the text typed next to a refused address, and everyone sees the address go', () => {
    const id = page()
    const b = browser(id)
    b.write(editor, [para('Начало.'), link('javascript:alert(1)'), para('Долгий рассказ о деде.')])
    expect(persist(id)).toEqual({ written: true })
    expect(stored(id)).toContain('Долгий рассказ о деде.')
    expect(stored(id)).toContain('сюда')
    expect(stored(id)).not.toContain('javascript:')
    expect(JSON.stringify(jsonFromDoc(b.doc))).not.toContain('javascript:')
    // The next edit goes on from there.
    b.write(editor, [...jsonFromDoc(b.doc).slice(0, 3), para('И ещё.')])
    expect(persist(id)).toEqual({ written: true })
    expect(stored(id)).toContain('И ещё.')
  })
  it('refuses an edit too large before it touches the page', () => {
    const id = page()
    const b = browser(id)
    const junk = new Y.Doc()
    junk.getText('elsewhere').insert(0, 'x'.repeat(MAX_EDIT_BYTES))
    expect(() => applyEdit(editor, id, b.epoch(), Y.encodeStateAsUpdate(junk))).toThrow(expect.objectContaining({ status: 413 }))
    expect(inspect(id)!.dirty).toBe(false)
    expect(getDb().select().from(schema.pageYupdates).where(eq(schema.pageYupdates.pageId, id)).all()).toEqual([])
  })
  it('stops one page from growing without end, edit by edit', () => {
    const id = page()
    const b = browser(id)
    const add = (i: number) => {
      const junk = new Y.Doc()
      junk.getText(`t${i}`).insert(0, String(i % 10).repeat(MAX_EDIT_BYTES - 1000))
      return applyEdit(editor, id, b.epoch(), Y.encodeStateAsUpdate(junk))
    }
    expect(() => { for (let i = 0; i < 6; i++) add(i) }).toThrow(expect.objectContaining({ status: 413 }))
    // Ordinary typing in the text still goes through to other pages, and this one still answers.
    expect(inspect(id)!.title).toBe('Жизнь')
  })
})
