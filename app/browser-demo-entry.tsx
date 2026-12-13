import { createRoot } from 'react-dom/client'
import './vendor-styles'
import { loadTable } from '../lib/i18n-load'
import { FamilyApp } from '../components/family-app'
import { Providers } from '../components/providers'
import { activateApiTransport } from '../lib/api-transport'
import { browserDemoTransport } from '../lib/browser-demo/api-transport'
import { BrowserDemoClient } from '../lib/browser-demo/client'
import { prepareDemoAvatars } from '../lib/browser-demo/avatars'
import { activateDemoMedia } from '../lib/browser-demo/media-url'
import { storageUnavailableMessage } from '../lib/browser-demo/open-error'
import type { Graph, Lang } from '../lib/types'

async function start() {
  const element = document.getElementById('app')
  if (!element) throw new Error('Missing demo root')
  const requestedLang = new URLSearchParams(location.search).get('lang')
  const lang = (['en', 'ru', 'ca', 'es'] as const).find((supported) => supported === requestedLang)
    ?? (navigator.language.toLowerCase().startsWith('ru') ? 'ru' : 'en')
  const client = new BrowserDemoClient(new Worker(process.env.NEXT_PUBLIC_DEMO_WORKER_JS ?? '/browser-demo/worker.js', { type: 'module' }))
  try {
    const [opened] = await Promise.all([
      client.request<{ archiveLang: Lang; familyName: string }>({ type: 'open', seed: lang, temporary: document.documentElement.hasAttribute('data-temporary') }),
      loadTable(lang),
    ])
    const graph = await client.request<Graph>({ type: 'graph' })
    await prepareDemoAvatars(client, graph)
    activateDemoMedia(client)
    activateApiTransport(browserDemoTransport(client))
    if (document.documentElement.hasAttribute('data-temporary')) {
      const close = document.getElementById('demo-message')
      if (close) close.hidden = true
      document.getElementById('demo-warning')?.removeAttribute('hidden')
    }
    createRoot(element).render(<Providers browserDemo><FamilyApp browserDemo assistantShown={false}
      me={{ id: 'demo', name: 'Demo', role: 'owner', personId: null }}
      lang={lang} archiveLang={opened.archiveLang} dateFormats={{ archive: 'auto', mine: null }} familyName={opened.familyName}
      providers={{ google: false, yandex: false, vk: false, telegram: null, email: false }}
      assistant={{ ready: false, reason: 'off', canFix: false }}
    /></Providers>)
  } catch (error) {
    client.close()
    const message = document.getElementById('demo-message')
    if (message) {
      const retry = document.createElement('button')
      retry.textContent = { ru: 'Не удалось открыть демо. Повторить', en: 'Demo failed to load. Try again', es: 'No se pudo cargar la demo. Reintentar', ca: 'No s’ha pogut carregar la demo. Torna-ho a provar' }[lang]
      retry.onclick = () => location.reload()
      message.replaceChildren(retry)
      return
    }
    element.textContent = (error as { status?: number } | null)?.status === 503 ? storageUnavailableMessage(lang === 'ru' ? 'ru' : 'en') : error instanceof Error ? error.message : String(error)
  }
}

void start()
