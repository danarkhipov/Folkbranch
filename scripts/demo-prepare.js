{
  const banner = document.querySelector('#demo-warning')
  new ResizeObserver(() => document.documentElement.style.setProperty('--notice-height', banner.offsetHeight + 'px')).observe(banner)
  if ('serviceWorker' in navigator) {
    const lang = document.documentElement.lang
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
          const timer = setTimeout(() => resolve(false), 120000)
          channel.port1.onmessage = ({ data }) => {
            clearTimeout(timer)
            resolve(data === 'ready')
          }
          active.postMessage(lang, [channel.port2])
        })
        channel.port1.close()
        if (ready) document.documentElement.dataset.offlineReady = lang
      } catch { /* Storage may be unavailable. The online demo still works. */ }
      running = false
      if (!document.documentElement.dataset.offlineReady && ++attempts < 3) setTimeout(prepare, 5000 * attempts)
    }
    // Let the initial tree render before competing for bandwidth.
    const observer = new MutationObserver(() => {
      if (banner.hidden) return
      observer.disconnect()
      window.addEventListener('online', prepare)
      document.addEventListener('visibilitychange', prepare)
      void prepare()
    })
    observer.observe(banner, { attributes: true, attributeFilter: ['hidden'] })
  }
}
