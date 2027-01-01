// "Use theirs, keep mine as a copy" (components/editor/use-text-choices.ts): the copy is made over the line, and what is typed
// while it is being made is part of mine too.
import { describe, expect, it, vi } from 'vitest'

const sent: { path: string; method?: string; json?: { content?: string; title?: string } }[] = []
let during: (path: string) => void = () => {}
vi.mock('@/lib/client', () => ({
  api: async (path: string, init?: { method?: string; json?: { content?: string } }) => {
    sent.push({ path, ...init })
    during(path)
    if (path === 'pages') return { id: 'copy', title: 'Life (my version)' }
    return { id: 'p', title: 'Life', content: '[]', updatedAt: 9 }
  },
}))
import { useTextChoices, type ChoicesInput } from '../components/editor/use-text-choices'

describe('theirs is taken', () => {
  it('what is typed while the copy of mine is being made is in the copy before it is dropped here', async () => {
    let text = 'mine'
    let copied: unknown
    const discard = vi.fn(() => { copied = sent.filter((s) => s.path === 'pages' || s.path === 'pages/copy').at(-1)?.json?.content })
    // Typed at the slowest moment: the copy is on its way, and again while theirs is read.
    during = (path) => { if (path === 'pages') text = 'mine, and more'; else if (path === 'pages/p' && text === 'mine, and more') text = 'mine, and more still' }
    const choices = useTextChoices({
      page: { id: 'p' }, personId: 'x', pages: [], queue: { peek: () => ({ title: 'Life', content: text }), discard, setBase: () => {} },
      text: { savedTitleRef: { current: '' }, show: () => {} }, server: { setTheirs: () => {}, setComparing: () => {}, setResolving: () => {} },
      qc: { invalidateQueries: () => {} }, notify: () => {}, t: (s: string) => s, setOffer: () => {},
    } as unknown as ChoicesInput)
    await choices.takeTheirs()
    expect(discard).toHaveBeenCalledTimes(1)
    expect(copied).toBe('mine, and more still')
    expect(text).toBe('mine, and more still')
  })
})
