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
  const language = document.documentElement.lang
  const commands = {
    ru: ['Скопировать команду', 'Скопировать промпт', 'Скопируйте выделенный текст'],
    en: ['Copy command', 'Copy prompt', 'Copy the selected text'],
    es: ['Copiar comando', 'Copiar instrucción', 'Copia el texto seleccionado'],
    ca: ['Copia l’ordre', 'Copia la instrucció', 'Copia el text seleccionat']
  }
  for (const command of [...document.querySelectorAll('#c-mac, #c-agent, .doc pre'), ...[...document.querySelectorAll('.doc p code, .doc li code')].filter(c => /^(curl|irm|\.\/folkbranch|docker|cd|npx) /.test(c.textContent))]) {
    const [label, copied, fallback] = labels[language] || labels.en
    const home = command.closest('.canvas') && commands[language]
    const copy = home ? home[command.id === 'c-agent' ? 1 : 0] : label
    const manual = home ? home[2] : fallback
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
      centerChoice(list, tab)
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

function centerChoice(row, item) {
  row.scrollLeft += item.getBoundingClientRect().left - row.getBoundingClientRect().left + (item.offsetWidth - row.clientWidth) / 2
}
// A row of choices that runs off the screen fades at that edge and offers an arrow to go there.
for (const row of document.querySelectorAll('.canvas .itab-list, .canvas .fcw fieldset')) {
  const rail = document.createElement('div')
  rail.className = 'tabRail'
  row.before(rail)
  rail.append(row)
  const arrows = [-1, 1].map(way => {
    const arrow = document.createElement('button')
    arrow.type = 'button'
    arrow.className = way < 0 ? 'railArrow back' : 'railArrow on'
    const directions = {
      ru: ['Прокрутить влево', 'Прокрутить вправо'],
      en: ['Scroll left', 'Scroll right'],
      es: ['Desplazar a la izquierda', 'Desplazar a la derecha'],
      ca: ['Desplaça cap a l’esquerra', 'Desplaça cap a la dreta']
    }
    arrow.setAttribute('aria-label', (directions[document.documentElement.lang] || directions.en)[way < 0 ? 0 : 1])
    arrow.onclick = () => row.scrollBy({ left: way * row.clientWidth * .7, behavior: 'smooth' })
    rail.append(arrow)
    return arrow
  })
  const mark = () => {
    const room = row.scrollWidth - row.clientWidth
    const back = room > 4 && row.scrollLeft > 4
    const on = room > 4 && row.scrollLeft < room - 4
    rail.classList.toggle('moreBack', back)
    rail.classList.toggle('moreOn', on)
    // Both slots stay while the row runs over, so the tabs do not shift; the dead end is only dimmed.
    for (const [i, arrow] of arrows.entries()) {
      arrow.hidden = room <= 4
      arrow.disabled = !(i ? on : back)
    }
  }
  row.addEventListener('change', event => {
    const label = event.target.closest('label')
    if (label) centerChoice(row, label)
  })
  row.addEventListener('scroll', mark, { passive: true })
  if ('ResizeObserver' in window) new ResizeObserver(mark).observe(row)
  mark()
}

// The size figures count up from zero once, when the reader reaches them.
{
  const figures = [...document.querySelectorAll('.tech .numbers.weights b')]
  if (figures.length && 'IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const seen = new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue
        seen.unobserve(target)
        const goal = Number(target.dataset.goal)
        let start
        const step = now => {
          start ??= now
          const part = Math.min(1, (now - start) / 1400)
          target.firstChild.textContent = String(Math.round(goal * (1 - (1 - part) ** 3)))
          if (part < 1) requestAnimationFrame(step)
        }
        requestAnimationFrame(step)
      }
    }, { rootMargin: '0px 0px -12% 0px' })
    for (const figure of figures) {
      const parts = figure.textContent.match(/^(\d+)(.*)$/s)
      if (!parts) continue
      figure.dataset.goal = parts[1]
      // The digits keep their full width while they run, so nothing beside them moves.
      const digits = document.createElement('span')
      digits.style.cssText = 'display:inline-block;text-align:right;font-variant-numeric:tabular-nums;min-width:' + parts[1].length + 'ch'
      digits.textContent = '0'
      figure.setAttribute('aria-label', figure.textContent)
      figure.replaceChildren(digits, parts[2])
      seen.observe(figure)
    }
  }
}

