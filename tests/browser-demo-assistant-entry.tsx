import { createRoot } from 'react-dom/client'
import '../app/vendor-styles'
import { FamilyApp } from '../components/family-app'
import { Providers } from '../components/providers'
import { activateApiTransport } from '../lib/api-transport'
import { browserDemoTransport } from '../lib/browser-demo/api-transport'
import { BrowserDemoClient } from '../lib/browser-demo/client'
import { prepareDemoAvatars } from '../lib/browser-demo/avatars'
import { activateDemoMedia } from '../lib/browser-demo/media-url'
import { createPreviewGatewayClient } from '../lib/browser-demo/ai-gateway-client'
import type { Graph } from '../lib/types'

async function start() {
  const worker = new BrowserDemoClient(new Worker('/browser-demo/worker.js', { type: 'module' }))
  await worker.request({ type: 'open', seed: 'en' })
  const graph = await worker.request<Graph>({ type: 'graph' })
  await prepareDemoAvatars(worker, graph)
  activateDemoMedia(worker)
  activateApiTransport(browserDemoTransport(worker))
  const gateway = createPreviewGatewayClient({ getVisitorGrant: async () => 'test-grant' })
  const ask = async (text: string, consent: true, signal?: AbortSignal) => {
    document.documentElement.dataset.testAiCalls = String(Number(document.documentElement.dataset.testAiCalls ?? 0) + 1)
    return gateway(text, consent, signal)
  }
  createRoot(document.getElementById('app')!).render(<Providers browserDemo><FamilyApp browserDemo
    browserAssistant={{ worker, ask }} me={{ id: 'demo', name: 'Demo', role: 'owner', personId: null }}
    lang="en" archiveLang="en" dateFormats={{ archive: 'auto', mine: null }} familyName="" providers={{ google: false, yandex: false, vk: false, telegram: null, email: false }}
    assistant={{ ready: false, reason: 'off', canFix: false }}
  /></Providers>)
}
void start()
