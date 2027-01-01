import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, expect, it, vi } from 'vitest'
import { AppProvider, type AppCtx } from '@/lib/client'
import { sync } from '@/lib/sync'
import type { Media } from '@/lib/types'
import { browserStorage } from './support/shared-pages'
import { afterSave, editDraft, photoDraft } from '@/components/person-photos/draft'
import { PhotoDetails } from '@/components/person-photos/details'

const photo = { id: 'pic', caption: 'Picnic', place: 'Park', date: '1932' } as Media
function render(readOnly = false) {
  const app = { t: (key: string) => key, me: { id: 'editor' }, dates: { lang: 'en', format: 'auto' } } as unknown as AppCtx
  return renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() },
    createElement(AppProvider, { value: app }, createElement(PhotoDetails, { photo, readOnly, saveRef: null }))))
}

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

it('reopens the photo with this editor’s queued changes in order and leaves other fields alone', () => {
  const edit = (user: string, id: string, patch: Record<string, string>) => ({
    id: 'change', key: 'media:' + id, entity: 'media', op: 'update', at: 1, user, payload: { id, patch },
  })
  vi.spyOn(sync, 'shown').mockReturnValue([
    edit('editor', 'pic', { caption: 'First', date: '~1940' }),
    edit('editor', 'pic', { caption: 'Family outing' }),
    edit('editor', 'other', { caption: 'Another picture' }),
    edit('other', 'pic', { caption: 'Another account' }),
  ])
  const html = render()
  expect(html).toContain('Family outing')
  expect(html).toContain('value="1940"')
  expect(html).toContain('value="Park"')
  expect(render(true)).toContain('Picnic')
})

it('recovers an unblurred draft only for its editor, archive and photo, without clearing a later edit in another tab', () => {
  vi.stubGlobal('localStorage', browserStorage())
  localStorage.setItem('folkbranch-sync-epoch:editor', 'one')
  const tab = photoDraft('editor', 'pic')
  expect(tab.keep(editDraft(tab.initial, photo, { caption: 'Not blurred' }))).toBe(true)
  expect(render()).toContain('Not blurred')
  expect(render(true)).not.toContain('Not blurred')
  expect(photoDraft('editor', 'other').initial.fields).toEqual({})
  expect(photoDraft('someone', 'pic').initial.fields).toEqual({})
  const second = photoDraft('editor', 'pic')
  expect(second.keep(editDraft(second.initial, photo, { caption: 'Newer' }))).toBe(true)
  expect(tab.keep({ fields: {}, seen: {} })).toBe(false)
  expect(render()).toContain('Newer')
  localStorage.setItem('folkbranch-sync-epoch:editor', 'two')
  expect(second.sameArchive()).toBe(false)
  expect(render()).not.toContain('Newer')
})

it('compares with what the editor saw before a refresh and preserves typing during the save', () => {
  const sent = editDraft({ fields: {}, seen: {} }, photo, { date: '4 May 1941', caption: '' })
  const later = editDraft(sent, { ...photo, date: '1942', place: 'School' }, { date: '5 May 1941', place: 'Lake' })
  expect(later.seen).toEqual({ date: '1932', caption: 'Picnic', place: 'School' })
  expect(afterSave(later, sent.fields, { date: '1941-05-04', caption: '' })).toEqual({
    fields: { date: '5 May 1941', place: 'Lake' },
    seen: { date: '1941-05-04', place: 'School' },
  })
})
