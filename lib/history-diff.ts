/** Ignore unchanged blocks on either side. Also bounds the word comparison on long, nearly identical paragraphs. */
export function changedSpan<T>(a: T[], b: T[]) {
  let start = 0, end = 0
  const n = Math.min(a.length, b.length)
  while (start < n && a[start] === b[start]) start++
  while (end < n - start && a[a.length - end - 1] === b[b.length - end - 1]) end++
  return { start, end, removed: a.slice(start, a.length - end), added: b.slice(start, b.length - end) }
}

type Part = { kind: 'same' | 'del' | 'ins'; text: string }
const tokens = (s: string) => s.match(/[\p{L}\p{M}\p{N}]+|\s+|./gu) ?? []

/** Longest common subsequence of words, preserving spaces and punctuation for both readings. */
export function wordDiff(before: string, after: string) {
  if (before.length + after.length > 100000) {
    const parts: Part[] = []
    if (before) parts.push({ kind: 'del', text: before })
    if (after) parts.push({ kind: 'ins', text: after })
    return parts
  }
  const words = tokens(before)
  const { start, end, removed: a, added: b } = changedSpan(words, tokens(after))
  const parts: Part[] = []
  const push = (kind: Part['kind'], text: string) => {
    if (!text) return
    const last = parts.at(-1)
    if (last?.kind === kind) last.text += text
    else parts.push({ kind, text })
  }
  push('same', words.slice(0, start).join(''))
  // A pasted chapter must not allocate a quadratic table.
  const m = a.length, n = b.length
  if (!m || !n || (m + 1) * (n + 1) > 100000) {
    push('del', a.join(''))
    push('ins', b.join(''))
  } else {
    const lengths = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1))
    for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) {
      lengths[i][j] = a[i] === b[j] ? 1 + lengths[i + 1][j + 1] : Math.max(lengths[i + 1][j], lengths[i][j + 1])
    }
    let i = 0, j = 0
    while (i < m && j < n) {
      if (a[i] === b[j]) { push('same', a[i++]); j++ }
      else if (lengths[i + 1][j] >= lengths[i][j + 1]) push('del', a[i++])
      else push('ins', b[j++])
    }
    push('del', a.slice(i).join(''))
    push('ins', b.slice(j).join(''))
  }
  push('same', words.slice(words.length - end).join(''))
  return parts
}
