// What a new window says while its sheet is put together: a card is printed from a window of its own, which would
// otherwise stay white for as long as the pages take to come. Browser only.
import { FIRST, SECOND } from '@/lib/brand'
import { LOADER_CSS } from '@/components/ui/loader-css'
import { escapeHtml } from '@/lib/util/html'

export function waitingPage(view: Window, { lang, title, first, cancel }: { lang: string; title: string; first: string; cancel: string }) {
  const doc = view.document
  doc.open()
  doc.write(`<!doctype html><html lang="${escapeHtml(lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title>
<style>${LOADER_CSS}body{box-sizing:border-box;margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;background:#f7f3ea;color:#2a2620;font:16px system-ui,sans-serif;text-align:center;padding:24px}
#say{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.fb-loader{width:48px;height:48px}button{font:inherit;min-height:44px;padding:8px 20px;border:1px solid #cdc4b0;border-radius:8px;background:#fff;color:inherit;cursor:pointer}</style></head>
<body class="fb-wait"><div class="fb-loader" aria-hidden="true"><svg viewBox="0 0 64 64"><path class="a" d="${FIRST}"/><path class="b" d="${SECOND}"/></svg></div>
<p role="status" id="say">${escapeHtml(first)}</p><button type="button">${escapeHtml(cancel)}</button></body></html>`)
  doc.close()
  doc.querySelector('button')!.onclick = () => view.close()
  return (text: string) => { const p = doc.getElementById('say'); if (p) p.textContent = text }
}
