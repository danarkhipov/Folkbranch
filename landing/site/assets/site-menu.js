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
    ru: ['Копировать', 'Скопировано', 'Скопируйте выделенное', 'Слушать', 'Пауза', 'Позиция в записи'],
    en: ['Copy', 'Copied', 'Copy the selection', 'Play', 'Pause', 'Recording position'],
    es: ['Copiar', 'Copiado', 'Copia la selección', 'Reproducir', 'Pausa', 'Posición de la grabación'],
    ca: ['Copia', 'Copiat', 'Copia la selecció', 'Reprodueix', 'Pausa', 'Posició de la gravació']
  }
  const [copy, copied, manual, play, pause, position] = labels[document.documentElement.lang] || labels.en
  for (const command of document.querySelectorAll('#c-mac, .doc pre')) {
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

  // Keep native controls until the browser knows the recording's real duration.
  const audio = document.querySelector('audio#listen')
  function player() {
    if (!audio.controls || !Number.isFinite(audio.duration) || audio.duration <= 0) return
    const row = document.createElement('div')
    row.className = 'recording'
    const toggle = document.createElement('button')
    toggle.type = 'button'
    const time = document.createElement('span')
    const seek = document.createElement('input')
    seek.type = 'range'
    seek.min = 0
    seek.step = 'any'
    seek.max = audio.duration
    seek.setAttribute('aria-label', position)
    seek.oninput = () => { audio.currentTime = Number(seek.value) }
    const clock = seconds => Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')
    const update = () => {
      toggle.setAttribute('aria-label', audio.paused ? play : pause)
      toggle.classList.toggle('playing', !audio.paused)
      seek.value = audio.currentTime
      time.textContent = clock(audio.currentTime) + ' / ' + clock(audio.duration)
      seek.setAttribute('aria-valuetext', time.textContent)
    }
    toggle.onclick = () => audio.paused ? audio.play() : audio.pause()
    for (const event of ['timeupdate', 'play', 'pause', 'ended']) audio.addEventListener(event, update)
    update()
    row.append(toggle, seek, time)
    audio.after(row)
    audio.controls = false
    audio.hidden = true
  }
  if (audio) {
    audio.addEventListener('loadedmetadata', player, { once: true })
    player()
  }
}
