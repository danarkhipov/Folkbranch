// What one save sends (docs/EDITOR-SAVE.md).
import { pageWeight } from '@/lib/page-text'

/** The body of a save: the text, the version it stands on, and a mark when emptying the page is what the person did. */
export const saveBody = (text: { title: string; content: unknown }, base: number | null) => ({ ...text, ...(base === null ? { separate: true } : { baseUpdatedAt: base }), ...(pageWeight(text.content) === 0 ? { intentional: true } : {}) })
/** A request that must survive the tab closing is limited by the browser to 64 KB, counted in bytes: Cyrillic is two a letter. */
export const KEEPALIVE_BYTES = 60_000
export const bytesOf = (s: string) => new TextEncoder().encode(s).length
