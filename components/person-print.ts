'use client'
// The card on paper: only what this person may see, in a separate printable view. Split from person-panel.tsx.
import { api, avatarUrl, type AppCtx } from '@/lib/client'
import { importRetry } from '@/lib/import-retry'
import { personName, type Graph, type Lang, type PageMeta, type Person, type Story } from '@/lib/types'

/** The card's printable sheet; also fetched ahead for use without a connection (lazy.tsx), from here so the files match. */
export const loadSheet = () => importRetry(() => Promise.all([import('@/lib/person-sheet'), import('./waiting-page')]))

export async function printPersonSheet({ person, graph, lang, t, notify }: { person: Person; graph: Graph; lang: Lang; t: (key: string) => string; notify: AppCtx['notify'] }) {

    // Open while the menu action still has a user gesture: iPad Safari may block a window opened after fetching pages.
    const printWindow = window.open('', '_blank')
    if (!printWindow) { notify(t('The sheet could not be made. Try again.')); return }
    try {
      const [{ personSheet }, { waitingPage }] = await loadSheet()
      const showStep = waitingPage(printWindow, { lang, title: personName(person) || t('Untitled'), first: t('Preparing the sheet…'), cancel: t('Cancel') })
      const list = await api<PageMeta[]>(`persons/${person.id}/pages`).catch(() => [] as PageMeta[])
      let loaded = 0
      const counted = () => showStep(`${t('Loading pages')}: ${t('{done} of {total}').replace('{done}', String(loaded)).replace('{total}', String(list.length))}`)
      if (list.length) counted()
      const pages = await Promise.all(list.map(async (m) => { const p = await api<{ title: string; content: string }>(`pages/${m.id}`); loaded++; counted(); return { title: p.title, content: JSON.parse(p.content || '[]') } }))
      // Closing the window is how this is cancelled.
      if (printWindow.closed) return
      showStep(t('Preparing the sheet…'))
      const stories = await api<Story[]>(`persons/${person.id}/stories`).catch(() => [] as Story[])
      const html = personSheet({ person, graph, pages, stories, avatar: avatarUrl(person), t, lang })
      const doc = printWindow.document
      doc.open()
      doc.write(html)
      doc.close()
      const button = doc.createElement('button')
      button.textContent = t('Print or save as PDF')
      button.type = 'button'
      button.onclick = () => printWindow.print()
      button.className = 'print-action'
      const style = doc.createElement('style')
      style.textContent = '.print-action{margin:12px 0;padding:10px 16px;font:inherit;cursor:pointer}@media print{.print-action{display:none}}'
      doc.head.append(style)
      doc.body.prepend(button)
      await Promise.all([...doc.images].map((img) => img.complete ? null : new Promise<void>((resolve) => {
        const done = () => resolve()
        img.addEventListener('load', done, { once: true })
        img.addEventListener('error', done, { once: true })
        setTimeout(done, 5000)
      })))
      printWindow.focus()
      printWindow.print()
    } catch (e) {
      if (printWindow.closed) return
      printWindow.close()
      notify(`${t('The sheet could not be made. Try again.')} ${(e as Error).message}`, [{ label: t('Try again'), run: () => void printPersonSheet({ person, graph, lang, t, notify }) }])
    }
}
