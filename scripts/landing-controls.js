// Progressive enhancements shared by the static pages and single-file exports.
{
  const labels = {
    ru: ['Копировать', 'Скопировано', 'Скопируйте выделенное'],
    en: ['Copy', 'Copied', 'Copy the selection'],
    es: ['Copiar', 'Copiado', 'Copia la selección'],
    ca: ['Copia', 'Copiat', 'Copia la selecció']
  }
  const [copy, copied, manual] = labels[document.documentElement.lang] || labels.en
  for (const command of [...document.querySelectorAll('#c-mac, .doc pre'), ...[...document.querySelectorAll('.doc p code, .doc li code')].filter(c => /^(curl|irm|\.\/folkbranch|docker|cd|npx) /.test(c.textContent))]) {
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
}
