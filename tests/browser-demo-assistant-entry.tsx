import { createRoot } from 'react-dom/client'
import { FamilyApp } from '../components/family-app'
import { Providers } from '../components/providers'
import { activateApiTransport } from '../lib/api-transport'
import { browserDemoTransport } from '../lib/browser-demo/api-transport'
import { BrowserDemoClient } from '../lib/browser-demo/client'
import { prepareDemoAvatars } from '../lib/browser-demo/avatars'
import { activateDemoMedia } from '../lib/browser-demo/media-url'
import type { Graph } from '../lib/types'

async function start() {
  const worker = new BrowserDemoClient(new Worker('/browser-demo/worker.js', { type: 'module' }))
  await worker.request({ type: 'open', seed: 'en' })
  const graph = await worker.request<Graph>({ type: 'graph' })
  await prepareDemoAvatars(worker, graph)
  activateDemoMedia(worker)
  activateApiTransport(browserDemoTransport(worker))
  const ask = async (text: string, consent: true, signal?: AbortSignal) => {
    document.documentElement.dataset.testAiCalls = String(Number(document.documentElement.dataset.testAiCalls ?? 0) + 1)
    const response = await fetch('/api/preview-ai/turn', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, consent, visitorGrant: 'test-grant' }), signal })
    if (!response.ok) throw new Error('Test gateway refused the request')
    return response.json()
  }
  createRoot(document.getElementById('app')!).render(<Providers browserDemo><FamilyApp browserDemo
    browserAssistant={{ worker, ask }} me={{ id: 'demo', name: 'Demo', role: 'owner', personId: null }}
    lang="en" archiveLang="en" familyName="" providers={{ google: false, yandex: false, vk: false, telegram: null, email: false }}
    assistant={{ ready: false, reason: 'off', canFix: false }}
  /></Providers>)
}
void start()
