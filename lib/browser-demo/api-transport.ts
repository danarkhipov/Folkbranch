import type { ApiTransport } from '../api-transport'
import { BrowserDemoClient } from './client'

export function browserDemoTransport(client: BrowserDemoClient): ApiTransport {
  return (path, init) => {
    if (init?.body !== undefined) return Promise.reject(Object.assign(new Error('This action is not available in the browser demo yet'), { status: 404 }))
    const method = init?.method ?? (init?.json !== undefined ? 'POST' : 'GET')
    return client.request({ type: 'api', method, path, json: init?.json })
  }
}
