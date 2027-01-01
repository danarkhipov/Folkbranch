// A story's title sits in the line of its history entry. The history is read by more people than the stories are: these
// entries are made by the real operations and read back by every kind of viewer, through every door that repeats a line.
import { beforeAll, describe, expect, it } from 'vitest'
import { assistantActor } from '../lib/agent/agent'
import { getDb, schema } from '../lib/db'
import type { Actor } from '../lib/ops/core'
import * as core from '../lib/ops/core'
import * as people from '../lib/ops/people'
import { dispatch } from '../lib/ops/proposals'
import { listHistory } from '../lib/ops/settings'
import * as stories from '../lib/ops/stories'
import { actorFromToken, createToken } from '../lib/ops/tokens'
import { toolsFor } from '../lib/ops/tools'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const editor: Actor = { userId: 'e', name: 'Editor', role: 'editor', personId: null }
const reader: Actor = { userId: 'r', name: 'Reader', role: 'reader', personId: null }

const make = (givenName: string, living = false) =>
  (people.createPerson(owner, { givenName, surname: 'Tellers', living, birthDate: living ? '1990' : '1900', ...(living ? {} : { deathDate: '1970' }) } as never) as unknown as { id: string }).id
const tell = (about: string, title: string, more: object = {}) => stories.createStory(owner, { about: [about], title, body: 'words', toldOn: '', tellerName: '', ...more } as never).id
const edit = (id: string, about: string, patch: object) => {
  const s = getDb().select().from(schema.stories).all().find((x) => x.id === id)!
  stories.updateStory(owner, id, { about: [about], ...patch, baseUpdatedAt: s.updatedAt })
}
const newest = () => listHistory(owner, 1)[0].id

let dead: string, teller: string
let gone: string

beforeAll(() => {
  dead = make('Ancestor')
  teller = make('Alive', true)
  // One story of each kind, and every step a story can take: made, changed, removed, brought back, removed again.
  const open = tell(dead, 'OPEN-TITLE')
  edit(open, dead, { title: 'OPEN-TITLE-2' })
  for (const [title, more] of [['PRIVATE-TITLE', { keepPrivate: true }], ['LIVING-TITLE', { tellerId: teller }]] as const) {
    const id = tell(dead, title, more)
    edit(id, dead, { title: `${title}-2` })
    stories.deleteStory(owner, id)
    const removal = newest()
    core.undo(owner, removal, 'Undone')
    core.undo(owner, newest(), 'Undone')
    gone = removal
  }
  // Kept private first, then renamed and shown: the older words stay where they were.
  const later = tell(dead, 'WAS-PRIVATE', { keepPrivate: true })
  edit(later, dead, { title: 'WAS-PRIVATE-2' })
  edit(later, dead, { title: 'SHOWN-TITLE', keepPrivate: false })
  // A public story that was removed: no one who may not read it now is told what it was called.
  const removed = tell(dead, 'REMOVED-TITLE')
  stories.deleteStory(owner, removed)
})

const HIDDEN = /PRIVATE-TITLE|LIVING-TITLE|WAS-PRIVATE/
const ANY = /-TITLE|WAS-PRIVATE/
const token = (role: 'reader' | 'editor') => actorFromToken(createToken(owner, { name: `key-${role}`, role, review: false }).token)!
const viewers = () => ({
  readerToken: token('reader'), readerAssistant: assistantActor(reader), editorToken: token('editor'),
  editorAssistant: assistantActor(editor), ownerAssistant: assistantActor(owner),
})
const lines = (a: Actor, person?: string) => listHistory(a, 500, person)
const said = (a: Actor, person?: string) => JSON.stringify(lines(a, person))

describe('story titles in the history', () => {
  it('stay as they were for an editor and the owner', () => {
    for (const a of [owner, editor]) {
      for (const title of ['OPEN-TITLE-2', 'PRIVATE-TITLE-2', 'LIVING-TITLE-2', 'WAS-PRIVATE-2', 'SHOWN-TITLE', 'REMOVED-TITLE']) expect(said(a)).toContain(title)
      expect(said(a, dead)).toContain('PRIVATE-TITLE')
    }
  })

  it('a reader is not told of an edit made while the story was private, now that it is open', () => {
    const about = make('Openedlater')
    const id = tell(about, 'KEPT-1', { keepPrivate: true })
    edit(id, about, { title: 'KEPT-2' })
    edit(id, about, { body: 'other words' })
    edit(id, about, { title: 'NOW-OPEN', keepPrivate: false })
    const opened = lines(reader, about).filter((l) => l.summary.includes('NOW-OPEN') || l.summary.includes('Story'))
    expect(opened).toEqual([])
    edit(id, about, { title: 'NOW-OPEN-2' })
    expect(lines(reader, about).filter((l) => l.summary.includes('«NOW-OPEN-2»'))).toHaveLength(1)
    expect(lines(reader).filter((l) => l.summary.includes('NOW-OPEN'))).toHaveLength(1)
  })

  it('nor on the card of someone who was taken off the story when it was opened', () => {
    const was = make('Takenoff'), now = make('Puton')
    const id = tell(was, 'MOVED-1', { keepPrivate: true })
    edit(id, was, { body: 'words of that time' })
    edit(id, was, { title: 'MOVED-2' })
    edit(id, now, { title: 'MOVED-OPEN', keepPrivate: false })
    expect(lines(reader, was).map((l) => l.summary).filter((s) => /Story|MOVED/.test(s))).toEqual([])
    expect(lines(owner, was).filter((l) => l.summary.includes('MOVED')).length).toBeGreaterThan(1)
    // Open again to that card, an edit made since is told there as anywhere.
    edit(id, was, { title: 'MOVED-BACK' })
    edit(id, was, { body: 'words of now' })
    expect(lines(reader, was).filter((l) => l.summary.includes('«MOVED-BACK»')).length).toBeGreaterThan(0)
  })

  it('a reader is told nothing of a story they may not read, in the whole history or one card\'s', () => {
    for (const text of [said(reader), said(reader, dead), said(reader, teller)]) expect(text).not.toMatch(HIDDEN)
    expect(said(reader)).not.toContain('REMOVED-TITLE')
    // Stories they may read are named as they are called now.
    const about = lines(reader, dead).map((e) => e.summary).filter((s) => s.includes('«'))
    expect(about.length).toBeGreaterThan(0)
    for (const line of about) expect(line).toMatch(/«(OPEN-TITLE-2|SHOWN-TITLE)»/)
    // Nor that anything happened to them: no entry is left of a hidden story.
    const ids = new Set(lines(reader).map((e) => e.id))
    for (const e of lines(owner).filter((x) => HIDDEN.test(x.summary) && !x.summary.includes('SHOWN'))) if (!e.summary.includes('WAS-PRIVATE')) expect(ids.has(e.id), e.summary).toBe(false)
  })

  it('a program learns that a story changed, never what it is called', () => {
    const v = viewers()
    for (const [name, a] of Object.entries(v)) {
      for (const text of [said(a), said(a, dead), said(a, teller)]) expect(text, name).not.toMatch(ANY)
      expect(lines(a).some((e) => e.kind === 'story' || /Рассказ/.test(e.summary)), name).toBe(true)
    }
    // Those who see everyone see every entry the owner does; a reader's program only those a reader would.
    for (const a of [v.editorToken, v.editorAssistant, v.ownerAssistant]) expect(lines(a).length).toBe(lines(owner).length)
    for (const a of [v.readerToken, v.readerAssistant]) expect(lines(a).length).toBeLessThan(lines(owner).length)
  })

  it('the get_history tool says no more than the history', async () => {
    for (const [name, a] of Object.entries(viewers())) {
      const tool = toolsFor(a, a.tokenId ? 'mcp' : 'assistant').find((t) => t.name === 'get_history')!
      expect(JSON.stringify(await tool.run(a, tool.input.parse({ limit: 200 }))), name).not.toMatch(ANY)
    }
  })

  it('undoing and rolling back repeat no title to a program', async () => {
    const v = viewers()
    core.undo(owner, gone, 'Undone')
    for (const a of [v.editorToken, v.editorAssistant]) {
      await expect(dispatch(a, 'undo', { historyId: gone })).rejects.toSatisfy((e: Error) => !ANY.test(e.message) && e.message.includes('already undone'))
    }
    await expect(dispatch(v.ownerAssistant, 'rollback_to', { historyId: gone })).rejects.toSatisfy((e: Error) => !ANY.test(e.message))
    await expect(dispatch(editor, 'undo', { historyId: gone })).rejects.toThrow('LIVING-TITLE')
    core.undo(owner, newest(), 'Undone')
    const answer = await dispatch(v.editorAssistant, 'undo', { historyId: gone })
    expect(JSON.stringify(answer)).not.toMatch(ANY)
    expect(answer).toHaveProperty('undone')
  })

  it('covers entries written by released versions, in either language of the day', () => {
    const row = { id: 'story-old', title: 'OLDEN-TITLE', body: '', tellerName: '', toldOn: '', keepPrivate: true, mediaId: null, durationSec: null, createdBy: 'x', createdAt: 1, updatedAt: 1 }
    const link = { id: 'sp-old', storyId: 'story-old', personId: dead, role: 'about' }
    getDb().insert(schema.history).values([
      { id: 'old-made', at: Date.now(), userId: 'o', actorName: 'Owner', summary: 'Ancestor Tellers: Рассказ «OLDEN-TITLE»', personIds: JSON.stringify([dead]), changes: JSON.stringify([{ table: 'stories', id: 'story-old', before: null, after: row }, { table: 'storyPeople', id: 'sp-old', before: null, after: link }]) },
      { id: 'old-gone', at: Date.now() + 1, userId: 'o', actorName: 'Owner', summary: 'Удалить: Рассказ «OLDEN-TITLE»', personIds: JSON.stringify([dead]), changes: JSON.stringify([{ table: 'storyPeople', id: 'sp-old', before: link, after: null }, { table: 'stories', id: 'story-old', before: row, after: null }]) },
    ]).run()
    expect(said(owner)).toContain('OLDEN-TITLE')
    expect(said(reader)).not.toContain('OLDEN-TITLE')
    for (const a of Object.values(viewers())) expect(said(a)).not.toContain('OLDEN-TITLE')
  })
})
