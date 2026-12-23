{
  const banner = document.querySelector('#demo-warning')
  new ResizeObserver(() => document.documentElement.style.setProperty('--notice-height', banner.offsetHeight + 'px')).observe(banner)
  if ('serviceWorker' in navigator) {
    const lang = document.documentElement.lang
    // Filled in by the build from lib/offline-flags.ts. Off, nothing is said about the copy and Data Saver does not hold it.
    const FULL_OFFLINE = /*FULL_OFFLINE*/false
    // The copy for use without a connection is about 9 MB: the banner says how far it is, never a download nobody sees.
    const WORDS = {
      ru: { some: 'Для работы без сети: {p}%', core: 'Без сети уже можно; догружаем {p}%', done: 'Работает без сети', save: 'Сохранить для работы без сети' },
      en: { some: 'For offline use: {p}%', core: 'Works offline now; adding {p}%', done: 'Works offline', save: 'Save for offline use' },
      es: { some: 'Para usar sin conexión: {p}%', core: 'Ya funciona sin conexión; añadiendo {p}%', done: 'Funciona sin conexión', save: 'Guardar para usar sin conexión' },
      ca: { some: 'Per fer servir sense connexió: {p}%', core: 'Ja funciona sense connexió; afegint {p}%', done: 'Funciona sense connexió', save: 'Desa per fer servir sense connexió' },
    }
    const words = WORDS[lang] || WORDS.en
    let line = null
    const say = (text, action) => {
      if (!FULL_OFFLINE) return
      if (!line) { line = document.createElement('span'); line.id = 'demo-offline'; line.style.cssText = 'display:inline-block;margin-left:8px;opacity:.82;font-variant-numeric:tabular-nums'; banner.append(line) }
      if (!action) { line.textContent = text; return }
      const button = document.createElement('button')
      button.textContent = text
      button.style.cssText = 'font:inherit;color:inherit;background:none;border:0;padding:0;text-decoration:underline;cursor:pointer'
      button.onclick = action
      line.replaceChildren(button)
    }
    let running = false
    let attempts = 0
    async function prepare() {
      if (running || !navigator.onLine || document.hidden || document.documentElement.dataset.offlineReady) return
      running = true
      try {
        await navigator.serviceWorker.register('/demo-sw.js')
        const { active } = await navigator.serviceWorker.ready
        const channel = new MessageChannel()
        const ready = await new Promise(resolve => {
          // Gives up only when nothing has moved for two minutes: a slow line that moves is left to finish.
          let timer
          const wait = () => { clearTimeout(timer); timer = setTimeout(() => resolve(false), 120000) }
          wait()
          channel.port1.onmessage = ({ data }) => {
            if (data === 'ready' || data === 'retry') { clearTimeout(timer); resolve(data === 'ready'); return }
            wait()
            if (data.core) document.documentElement.dataset.offlineCore = lang
            say((data.core ? words.core : words.some).replace('{p}', Math.floor(data.done / Math.max(1, data.total) * 100)))
          }
          active.postMessage(lang, [channel.port2])
        })
        channel.port1.close()
        if (ready) { document.documentElement.dataset.offlineReady = lang; say(words.done) }
      } catch { /* Storage may be unavailable. The online demo still works. */ }
      running = false
      if (!document.documentElement.dataset.offlineReady && ++attempts < 3) setTimeout(prepare, 5000 * attempts)
    }
    let asked = 0, begun = false, timer
    // On a line that took long to show the tree, the copy starts only after a quiet spell, so the first things the visitor
    // opens have the line to themselves; a quick line starts at once.
    let quiet = 1000
    const wait = () => {
      clearTimeout(timer)
      if (!begun) timer = setTimeout(() => (window.requestIdleCallback || setTimeout)(() => { begun = true; void prepare() }), quiet)
    }
    const busy = () => {
      if (!begun) { wait(); return }
      if (Date.now() - asked < 800) return
      asked = Date.now()
      navigator.serviceWorker.controller?.postMessage('busy')
    }
    const start = () => {
      window.addEventListener('pointerdown', busy, true)
      window.addEventListener('keydown', busy, true)
      window.addEventListener('online', () => { if (begun) void prepare() })
      document.addEventListener('visibilitychange', () => { if (begun) void prepare() })
      // After the tree has settled, in a moment the page has nothing else to do.
      if (performance.now() > 6000) quiet = 10000
      wait()
    }
    // Let the initial tree render before competing for bandwidth.
    const observer = new MutationObserver(() => {
      if (banner.hidden) return
      observer.disconnect()
      // The line keeps its place from the moment the banner shows, so nothing moves when the figures come.
      say('\u00a0')
      // A visitor who asked the browser to save data decides for themselves.
      // With Data Saver on, nothing is fetched ahead (about 9 MB of windows and the offline copy): the windows load when opened.
      if (navigator.connection?.saveData) { if (FULL_OFFLINE) say(words.save, () => { say(words.some.replace('{p}', 0)); start() }) }
      else start()
    })
    observer.observe(banner, { attributes: true, attributeFilter: ['hidden'] })
  }
}
