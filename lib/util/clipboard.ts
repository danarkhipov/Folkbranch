// Text onto the clipboard, written once. Browser only.

/**
 * Puts text on the clipboard. The async clipboard exists only on https and localhost: elsewhere (a home network
 * address) a hidden textarea and `execCommand` do it the old way. False when the browser refuses both, so the caller
 * can show the text itself.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      const area = document.createElement('textarea')
      area.value = text
      area.setAttribute('readonly', '')
      area.style.cssText = 'position:fixed;top:0;left:0;opacity:0'
      document.body.appendChild(area)
      area.select()
      const done = document.execCommand('copy')
      area.remove()
      return done
    } catch {
      return false
    }
  }
}
