// Request storage only when the visitor chooses to keep the fictional demo.
const banner = document.querySelector('#demo-warning')
new ResizeObserver(() => document.documentElement.style.setProperty('--notice-height', banner.offsetHeight + 'px')).observe(banner)
if ('serviceWorker' in navigator) {
  const lang = document.documentElement.lang
  const labels = {
    ru: ['Скачать демо для работы без сети', 'Демо доступно без сети', 'Повторить загрузку'],
    en: ['Download demo for offline use', 'Demo available offline', 'Retry download'],
    es: ['Descargar demo sin conexión', 'Demo disponible sin conexión', 'Reintentar descarga'],
    ca: ['Baixa la demo per utilitzar-la sense connexió', 'Demo disponible sense connexió', 'Torna-ho a provar'],
  }[lang]
  const button = document.createElement('button')
  button.type = 'button'
  button.setAttribute('aria-label', labels[0])
  button.title = labels[0]
  button.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></svg>'
  button.style.cssText = 'color:inherit;min-width:44px;min-height:44px;flex:none;display:grid;place-items:center;cursor:pointer;font:inherit'
  banner.append(button)
  button.onclick = async () => {
    button.disabled = true
    button.textContent = '0%'
    try {
      await navigator.serviceWorker.register('/demo-sw.js')
      const { active } = await navigator.serviceWorker.ready
      if (!active) throw Error('No worker')
      const channel = new MessageChannel()
      channel.port1.onmessage = ({ data }) => {
        if (typeof data === 'number') { button.textContent = data + '%'; return }
        channel.port1.close()
        button.disabled = data === 'ready'
        button.title = labels[data === 'ready' ? 1 : 2]
        button.setAttribute('aria-label', button.title)
        button.textContent = data === 'ready' ? '✓' : '↻'
      }
      active.postMessage(lang, [channel.port2])
    } catch {
      button.disabled = false
      button.setAttribute('aria-label', labels[2])
      button.textContent = '↻'
    }
  }
}
