for(const panel of document.querySelectorAll('header details.directory,header details.locale')){
 let timer,hovered=false
 const close=()=>{clearTimeout(timer);hovered=false;panel.open=false}
 if(panel.matches('.directory')){
  const trigger=panel.querySelector('summary')
  panel.addEventListener('pointerenter',e=>{
   clearTimeout(timer)
   if(e.pointerType!=='mouse'||!trigger.querySelector('.t-wide').offsetWidth||panel.open)return
   document.querySelector('header .locale').open=false
   hovered=true
   panel.open=true
  })
  panel.addEventListener('pointerleave',()=>{
   if(hovered)timer=setTimeout(()=>{if(!panel.contains(document.activeElement))close()},220)
  })
  trigger.addEventListener('click',e=>{
   if(hovered&&e.detail){e.preventDefault();hovered=false}
  })
 }
 document.addEventListener('click',e=>{if(!panel.contains(e.target)||e.target.closest('a'))close()})
 document.addEventListener('keydown',e=>{if(panel.open&&e.key==='Escape'){e.stopPropagation();close();panel.querySelector('summary').focus()}},true)
 panel.addEventListener('focusout',e=>{if(e.relatedTarget&&!panel.contains(e.relatedTarget))close()})
}
// Progressive enhancements shared by the static pages and single-file exports.
{
  const labels = {
    ru: ['Копировать', 'Скопировано', 'Скопируйте выделенное'],
    en: ['Copy', 'Copied', 'Copy the selection'],
    es: ['Copiar', 'Copiado', 'Copia la selección'],
    ca: ['Copia', 'Copiat', 'Copia la selecció']
  }
  const [copy, copied, manual] = labels[document.documentElement.lang] || labels.en
  for (const command of [...document.querySelectorAll('#c-mac, #c-agent, .doc pre'), ...[...document.querySelectorAll('.doc p code, .doc li code')].filter(c => /^(curl|irm|\.\/folkbranch|docker|cd|npx) /.test(c.textContent))]) {
    const line = document.createElement('div')
    line.className = 'command-line'
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = copy
    button.setAttribute('aria-live', 'polite')
    command.before(line)
    line.append(command, button)
    let reset
    button.onclick = async () => {
      try {
        await navigator.clipboard.writeText(command.textContent)
        button.textContent = copied
      } catch {
        const selection = window.getSelection()
        selection.selectAllChildren(command)
        if (document.execCommand('copy')) {
          selection.removeAllRanges()
          button.textContent = copied
        } else button.textContent = manual
      }
      clearTimeout(reset)
      reset = setTimeout(() => { button.textContent = copy }, 2500)
    }
  }

  // A long command breaks after a slash, not in the middle of a word; the copied text is unchanged.
  for (const code of document.querySelectorAll('#c-mac, #c-agent')) {
    const parts = code.textContent.split('/')
    code.textContent = ''
    parts.forEach((part, i) => { code.append(i < parts.length - 1 ? part + '/' : part, document.createElement('wbr')) })
  }

  // Installation tabs. Without scripts every way stays on the page, one after another.
  for (const list of document.querySelectorAll('.itab-list')) {
    const tabs = [...list.querySelectorAll('[role="tab"]')]
    const show = (tab, focus) => {
      for (const other of tabs) {
        const on = other === tab
        other.setAttribute('aria-selected', on)
        other.tabIndex = on ? 0 : -1
        document.getElementById(other.getAttribute('aria-controls')).hidden = !on
      }
      if (focus) tab.focus()
    }
    list.hidden = false
    for (const [i, tab] of tabs.entries()) {
      tab.addEventListener('click', () => show(tab))
      tab.addEventListener('keydown', event => {
        const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
        if (!step) return
        event.preventDefault()
        show(tabs[(i + step + tabs.length) % tabs.length], true)
      })
    }
    // Open the reader's own system first; a phone keeps the Mac and Linux command.
    show(tabs[0].id === 'tab-mac' && /Windows/.test(navigator.userAgent) ? tabs[1] : tabs[0])
  }
}
