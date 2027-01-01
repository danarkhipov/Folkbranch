import type { ApiTransport } from '../api-transport'
import { BrowserDemoClient } from './client'
import { checkDemoPhotoBytes } from '../photos/upload-contract'
import { errorFor } from '../i18n-errors'
import type { OpError } from '../op-error'
import type { Lang } from '../languages'

/** The demo's refusals reach the visitor in their language, as a server's would. */
export function browserDemoTransport(client: BrowserDemoClient, lang: Lang = 'en'): ApiTransport {
  const refuse = (error: unknown) => {
    const e = error as OpError
    throw Object.assign(new Error(errorFor(e, lang)), { status: e.status })
  }
  const answer: ApiTransport = (path, init) => {
    if (path === 'media' && (init?.method ?? (init?.body ? 'POST' : 'GET')) === 'POST' && init?.body instanceof FormData) {
      const file = init.body.get('file')
      const personId = init.body.get('personId')
      if (!(file instanceof File) || typeof personId !== 'string' || !personId) return Promise.reject(Object.assign(new Error('Choose a photo for a person.'), { status: 400 }))
      try { checkDemoPhotoBytes(file.size) }
      catch (error) { return Promise.reject(error) }
      return client.request({ type: 'media.upload', file, personId })
    }
    if (init?.body !== undefined) return Promise.reject(Object.assign(new Error('This action is not available in the browser demo yet'), { status: 404 }))
    const method = init?.method ?? (init?.json !== undefined ? 'POST' : 'GET')
    return client.request({ type: 'api', method, path, json: init?.json })
  }
  return (path, init) => answer(path, init).catch(refuse)
}
