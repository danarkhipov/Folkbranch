// A page says how big its pictures are, so the editor keeps their places before they come and the text does not move.
import { expect, it } from 'vitest'
import sharp from 'sharp'
import type { Actor } from '../lib/ops/core'

it('gives the size of each picture in the text, and of no other', async () => {
  const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
  const { createPerson } = await import('../lib/ops/people')
  const { createPage, getPage } = await import('../lib/ops/pages')
  const { uploadMedia } = await import('../lib/ops/media')
  const draw = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: '#864' } }).jpeg().toBuffer()
  const person = createPerson(owner, { givenName: 'Анна', surname: 'Лесова' }).id
  const shown = await uploadMedia(owner, await draw(60, 40), 'шире.jpg', person), apart = await uploadMedia(owner, await draw(20, 50), 'выше.jpg', person)
  const page = createPage(owner, { personId: person, title: 'Жизнь', content: [{ type: 'image', props: { url: `/api/v1/media/${shown.id}/file?size=medium` } }] })
  expect(getPage(owner, page.id).pictures).toEqual({ [shown.id]: [60, 40] })
  expect(apart.id).not.toBe(shown.id)
})
