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

  // Our own drawing of the recording instead of the browser's player. The bars are the loudness of that very
  // file (72 steps), so a recording without them keeps the native controls.
  const waves = {
    '/assets/stories/es.m4a': {
      seconds: 6.31,
      words: document.documentElement.lang === 'ca'
        ? ['Reprodueix la gravació', 'Pausa', 'Posició de reproducció']
        : ['Reproducir grabación', 'Pausa', 'Posición de reproducción'],
      bars: '99 92 89 81 73 86 70 98 92 89 91 93 91 88 92 96 91 93 88 88 81 87 92 78 95 90 25 92 91 94 90 49 8 8 88 96 94 95 50 80 84 89 83 100 86 19 90 73 94 97 41 88 59 8 8 8 86 95 88 94 91 91 87 68 93 81 93 99 88 86 79 25'
    },
    '/assets/stories/en.m4a': {
      seconds: 5.20,
      words: ['Play recording', 'Pause', 'Playback position'],
      bars: '88 94 72 46 73 97 94 88 85 89 78 50 93 96 90 84 84 65 80 81 83 60 88 85 96 100 82 55 97 96 69 85 73 14 8 8 13 100 95 28 94 93 86 86 82 90 86 26 87 87 32 87 94 91 59 9 8 8 96 92 56 46 90 87 37 80 83 62 88 87 39 12'
    },
    '/assets/stories/ru.m4a': {
      seconds: 6.18,
      words: ['Слушать запись', 'Пауза', 'Место в записи'],
      bars: '94 90 80 89 90 92 53 94 88 87 43 60 73 77 100 86 57 68 69 96 92 57 8 8 64 78 87 69 56 12 8 8 53 18 80 83 97 75 44 45 15 50 63 46 77 76 22 47 78 45 8 8 8 67 91 85 91 96 77 70 26 47 8 55 89 27 43 83 100 87 52 8'
    }
  }
  const audio = document.querySelector('audio#listen')
  const wave = audio && waves[audio.getAttribute('src')]
  if (wave) {
    const [play, pause, position] = wave.words
    const make = (tag, name) => Object.assign(document.createElement(tag), name && { className: name })
    const row = make('div', 'recording')
    const toggle = make('button')
    toggle.type = 'button'
    const track = make('span', 'track')
    const bars = wave.bars.split(' ').map(level => {
      const bar = make('i')
      bar.style.height = level + '%'
      return bar
    })
    const seek = make('input')
    Object.assign(seek, { type: 'range', min: 0, max: wave.seconds, step: 'any', value: 0 })
    seek.setAttribute('aria-label', position)
    track.append(...bars, seek)
    const time = make('span', 'time')
    const clock = seconds => Math.floor(seconds / 60) + ':' + String(Math.round(seconds % 60)).padStart(2, '0')
    const length = () => Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : wave.seconds
    let frame
    const update = () => {
      const now = audio.currentTime
      const heard = Math.round(now / length() * bars.length)
      bars.forEach((bar, i) => bar.classList.toggle('heard', i < heard))
      seek.max = length()
      seek.value = now
      time.textContent = clock(now > 0 && !audio.ended ? now : length())
      seek.setAttribute('aria-valuetext', clock(now) + ' / ' + clock(length()))
      toggle.setAttribute('aria-label', audio.paused ? play : pause)
      row.classList.toggle('playing', !audio.paused)
      cancelAnimationFrame(frame)
      if (!audio.paused) frame = requestAnimationFrame(update)
    }
    toggle.onclick = () => audio.paused ? audio.play().catch(update) : audio.pause()
    seek.oninput = () => {
      audio.currentTime = Number(seek.value)
      update()
    }
    for (const event of ['loadedmetadata', 'play', 'pause', 'ended', 'seeked']) audio.addEventListener(event, update)
    update()
    row.append(toggle, track, time)
    audio.after(row)
    audio.controls = false
    audio.hidden = true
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
    arrows[0].hidden = !back
    arrows[1].hidden = !on
  }
  row.addEventListener('change', event => {
    const label = event.target.closest('label')
    if (label) centerChoice(row, label)
  })
  row.addEventListener('scroll', mark, { passive: true })
  if ('ResizeObserver' in window) new ResizeObserver(mark).observe(row)
  mark()
}
