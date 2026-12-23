import { createRoot } from 'react-dom/client'
import './vendor-styles'
import { loadTable } from '../lib/i18n-load'
import { hasTable } from '../lib/i18n'
import { SOURCE_LANG } from '../lib/languages'
import { FamilyApp } from '../components/family-app'
import { DemoBoundary } from '../components/demo-boundary'
import { Providers } from '../components/providers'
import { activateApiTransport } from '../lib/api-transport'
import { browserDemoTransport } from '../lib/browser-demo/api-transport'
import { BrowserDemoClient } from '../lib/browser-demo/client'
import { prepareDemoAvatars } from '../lib/browser-demo/avatars'
import { activateDemoMedia } from '../lib/browser-demo/media-url'
import { storageUnavailableMessage } from '../lib/browser-demo/open-error'
import type { ChartLook } from '../lib/chart-look'
import { progress, progressMark, STEP } from '../components/ui/loader-progress'
import type { Graph, Lang } from '../lib/types'

async function start() {
  const element = document.getElementById('app')
  if (!element) throw new Error('Missing demo root')
  const requestedLang = new URLSearchParams(location.search).get('lang')
  const lang = (['en', 'ru', 'ca', 'es'] as const).find((supported) => supported === requestedLang)
    ?? (navigator.language.toLowerCase().startsWith('ru') ? 'ru' : 'en')
  const temporary = document.documentElement.hasAttribute('data-temporary')
  // Without workers or WebAssembly nothing here can run: say so, instead of a loader that never ends.
  if (typeof Worker === 'undefined' || typeof WebAssembly === 'undefined') {
    const old = (window as { folkbranchOld?: () => void }).folkbranchOld
    if (old) old()
    else element.textContent = {
      ru: 'Этот браузер слишком старый для демо. Обновите его или откройте демо в другом браузере.',
      en: 'This browser is too old to run the demo. Update it or open the demo in another browser.',
      es: 'Este navegador es demasiado antiguo para la demo. Actualízalo o abre la demo en otro navegador.',
      ca: 'Aquest navegador és massa antic per a la demo. Actualitza’l o obre la demo en un altre navegador.',
    }[lang]
    return
  }
  const worker = new Worker(process.env.NEXT_PUBLIC_DEMO_WORKER_JS ?? '/browser-demo/worker.js', { type: 'module' })
  const client = new BrowserDemoClient(worker)
  try {
    // On the loader (components/ui/loader-progress.ts): opening the archive in this browser and the language are the start of the
    // app, the family and its portraits are the data.
    // In thousandths: each step the worker tells as it opens the archive (lib/browser-demo/worker.ts: it runs, the list of changes, the
    // family asked for, come, checked, the archive open) and the two answers a tenth or so, the family's bytes as they come the rest.
    let ticks = 0, bytes = 0
    const START = 1000, TICKS = 8, TICK = 90
    const say = () => progress(STEP.start, Math.min(TICKS, ticks) * TICK + Math.round((START - TICKS * TICK) * bytes), START, TICK)
    const tick = () => { ticks++; say() }
    const files = (e: MessageEvent<{ phase?: string; seed?: [number, number] }>) => {
      if (e.data?.seed) { bytes = e.data.seed[1] ? e.data.seed[0] / e.data.seed[1] : 0; say() }
      else if (e.data?.phase) { progressMark(e.data.phase); tick() }
    }
    worker.addEventListener('message', files)
    say()
    const [opened] = await Promise.all([
      client.request<{ archiveLang: Lang; familyName: string; chartLook: ChartLook }>({ type: 'open', seed: lang, temporary }).then((r) => { tick(); return r }),
      // A table that did not come would leave the demo in the wrong language: that is a failed opening, with its retry.
      loadTable(lang).then(() => { if (lang !== SOURCE_LANG && !hasTable(lang)) throw new Error('Language file unavailable'); tick() }),
    ])
    worker.removeEventListener('message', files)
    progress(STEP.data, 0, 2)
    const graph = await client.request<Graph>({ type: 'graph' })
    progress(STEP.data, 1, 2)
    await prepareDemoAvatars(client, graph, temporary)
    progress(STEP.data, 2, 2)
    activateDemoMedia(client)
    activateApiTransport(browserDemoTransport(client))
    if (temporary) {
      const close = document.getElementById('demo-message')
      if (close) close.hidden = true
      document.getElementById('demo-warning')?.removeAttribute('hidden')
    }
    createRoot(element).render(<DemoBoundary lang={lang}><Providers browserDemo><FamilyApp browserDemo assistantShown={false}
      me={{ id: 'demo', name: 'Demo', role: 'owner', personId: null }}
      lang={lang} archiveLang={opened.archiveLang} dateFormats={{ archive: 'auto', mine: null }} familyName={opened.familyName} chartLook={opened.chartLook}
      providers={{ google: false, yandex: false, vk: false, telegram: null, email: false }}
      assistant={{ ready: false, reason: 'off', canFix: false }}
    /></Providers></DemoBoundary>)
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
    element.textContent = (error as { status?: number } | null)?.status === 503 ? storageUnavailableMessage(lang) : error instanceof Error ? error.message : String(error)
  }
}

void start()
