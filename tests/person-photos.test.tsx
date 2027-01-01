import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { expect, it } from 'vitest'
import { PhotosTab } from '@/components/person-photos'
import { PhotoDetails } from '@/components/person-photos/details'
import { PhotoCopyTools } from '@/components/person-photos/copy'
import { AppProvider, type AppCtx } from '@/lib/client'
import { qk } from '@/lib/query-keys'
import type { Media, Person } from '@/lib/types'

const person = { id: 'p' } as Person
const photo: Media = { id: 'photo', mime: 'image/jpeg', width: 10, height: 8, createdAt: 1, kind: 'image', caption: 'Picnic', date: '~1932', place: 'Park', tags: [], originalName: 'picnic.jpg' }
const gallery = createElement(PhotosTab, { person })

function draw(content: ReactNode, photos: Media[], canEdit: boolean) {
  const app = { t: (key: string) => key, canEdit, lang: 'en', archiveLang: 'en', dates: { lang: 'en', format: 'auto' } } as unknown as AppCtx
  const client = new QueryClient()
  client.setQueryData(qk.mediaOf(person.id), photos)
  return renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(AppProvider, { value: app }, content)))
}

it('offers the same multi-file ZIP chooser to editors on an empty card, with no upload prompt for readers', () => {
  const editor = draw(gallery, [], true)
  expect(editor).toContain('data-photo-drop=')
  expect(editor).toContain('multiple=""')
  expect(editor).toContain('accept="image/*,.zip"')
  const viewer = draw(gallery, [], false)
  expect(viewer).toContain('No photos yet')
  expect(viewer).not.toContain('type="file"')
  expect(viewer).not.toContain('data-photo-drop=')
})

it('keeps a thousand-photo album searchable without mounting a thousand thumbnails', () => {
  const album = Array.from({ length: 1000 }, (_, i) => ({ ...photo, id: String(i) }))
  const html = draw(gallery, album, false)
  expect(html.match(/data-thumb=/g)).toHaveLength(36)
  expect(html).toContain('aria-label="Search"')
  expect(html).toContain('aria-label="Next page"')
  expect(html).not.toContain('data-id="999"')
})

it('names all photo fields and keeps date accuracy separate from the year, even for a reader', () => {
  const reader = draw(createElement(PhotoDetails, { photo, readOnly: true, saveRef: null }), [], false)
  for (const name of ['Year or date', 'Date accuracy', 'Caption', 'Place']) {
    expect(reader).toContain(`aria-label="${name}"`)
    expect(reader).toContain(`>${name}</span>`)
  }
  expect(reader).toContain('value="1932"')
  expect(reader.match(/readOnly=""/g)).toHaveLength(3)
})

it('offers crop and rotation directly without another dialog', () => {
  const renderTools = (start: 0 | 1 | null) => draw(createElement(PhotoCopyTools, { photo, start, disabled: false, onStart: () => {}, cancelRef: null }), [], true)
  const tools = renderTools(null)
  expect(tools).toContain('aria-label="Crop photo"')
  expect(tools).toContain('aria-label="Rotate 90°"')
  expect(tools).not.toContain('aria-haspopup="dialog"')
  const editing = renderTools(1)
  expect(editing).toContain('Download copy')
  expect(editing).toContain('Cancel')
  expect(editing).not.toContain('role="dialog"')
})

it('gives editors the original without treating a file as a thumbnail or exposing it to readers', () => {
  const file: Media = { ...photo, kind: 'file', id: 'original', originalName: 'walk.heic', caption: '' }
  const editor = draw(gallery, [file, photo], true)
  expect(editor).toContain('walk.heic')
  expect(editor).toContain('Preview unavailable')
  expect(editor).toContain('href="/api/v1/media/original/file?size=orig"')
  expect(editor).toContain('aria-label="Delete"')
  expect(editor.match(/data-thumb=/g)).toHaveLength(1)
  const reader = draw(gallery, [file], false)
  expect(reader).toContain('No photos yet')
  expect(reader).not.toContain('walk.heic')
  expect(reader).not.toContain('/media/original/')
})
