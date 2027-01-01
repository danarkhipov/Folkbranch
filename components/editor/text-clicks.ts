// A press in the text: a mention goes to the person, a source or a link opens in a new tab, a photo opens the viewer.
import type { MouseEvent } from 'react'
import type { Source } from '@/lib/types'

export function textClick(e: MouseEvent, sources: Source[], focus: (id: string, options: { center: boolean }) => void) {
    const el = e.target as HTMLElement
    const mention = el.closest<HTMLElement>('[data-mention]')?.dataset.mention
    if (mention) focus(mention, { center: true })
    const cited = sources.find((s) => s.id === el.closest<HTMLElement>('[data-citation]')?.dataset.citation)
    if (cited && /^https?:\/\//.test(cited.url)) window.open(cited.url, '_blank', 'noopener,noreferrer')
    const href = el.closest<HTMLAnchorElement>('.bn-editor a')?.href
    if (href && /^https?:\/\//.test(href)) {
      e.preventDefault()
      window.open(href, '_blank', 'noopener,noreferrer')
    }
}

/** The photo in the text is the same file with the same tags, so it opens the same viewer. */
export function textDoubleClick(e: MouseEvent, openPhoto: (id: string) => void) {
    const img = (e.target as HTMLElement).closest('img')
    const id = img?.getAttribute('src')?.match(/\/api\/v1\/media\/([^/]+)\/file/)?.[1]
    if (id) openPhoto(id)
}
