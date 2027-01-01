// One conversation with the assistant as two places hold it: what the archive has, and what a tab or a device sends.
// Nothing either of them holds is lost: what one has gone further with is taken, and when each has something the other
// lacks they are two conversations from there on (lib/ops/chats.ts keeps both).
import type { UIMessage } from 'ai'

/** A conversation's title: the first thing the person asked, cut short. */
export function chatTitle(messages: UIMessage[]) {
  const first = messages.find((m) => m.role === 'user')?.parts.find((p) => p.type === 'text')
  const text = first && 'text' in first ? first.text.trim().replace(/\s+/g, ' ') : ''
  return text.length > 60 ? `${text.slice(0, 57)}…` : text
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a part of any kind, read by the few fields that move
type Part = any

/** The same JSON whatever order the keys came in. */
const stable = (v: unknown): string => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x))

/** How far a step of the assistant has come. */
const RANK: Record<string, number> = { 'input-streaming': 0, 'input-available': 1, 'approval-requested': 2, 'approval-responded': 3, 'output-available': 5, 'output-error': 5, 'output-denied': 5 }
const rank = (p: Part) => (p.preliminary ? 4 : (RANK[p.state] ?? 0))

/** Whether `later` is `earlier` gone further: nothing `earlier` says is missing or said otherwise. */
function partExtends(earlier: Part, later: Part) {
  if (earlier.type !== later.type) return false
  if (typeof earlier.text === 'string') return typeof later.text === 'string' && later.text.startsWith(earlier.text)
  if (earlier.toolCallId) {
    if (earlier.toolCallId !== later.toolCallId) return false
    // A yes in one place and a no in another are not one story.
    if (typeof earlier.approval?.approved === 'boolean' && later.approval?.approved !== earlier.approval.approved) return false
    return rank(later) > rank(earlier) || stable(earlier) === stable(later)
  }
  return stable(earlier) === stable(later)
}

const extendsMessage = (earlier: UIMessage, later: UIMessage) =>
  earlier.role === later.role && later.parts.length >= earlier.parts.length && earlier.parts.every((p, i) => partExtends(p, later.parts[i]))

/** `dropped`: messages the person replaced on purpose (an answer asked for again). `conflict`: the message they part at. */
export function mergeChat(stored: UIMessage[], sent: UIMessage[], dropped: ReadonlySet<string> = new Set()): { messages: UIMessage[] } | { conflict: string } {
  const kept = stored.filter((m) => !dropped.has(m.id))
  const byId = new Map(kept.map((m) => [m.id, m]))
  const sentIds = new Set(sent.map((m) => m.id))
  const further = new Map<string, UIMessage>()
  let conflict: string | undefined
  for (const m of sent) {
    const old = byId.get(m.id)
    if (!old) continue
    if (extendsMessage(old, m)) further.set(m.id, m)
    else if (!extendsMessage(m, old)) conflict ??= m.id
  }
  const added = sent.filter((m) => !byId.has(m.id))
  const missing = kept.some((m) => !sentIds.has(m.id))
  if (conflict || (added.length && missing)) return { conflict: conflict ?? added[0].id }
  return { messages: missing ? kept.map((m) => further.get(m.id) ?? m) : sent.map((m) => (byId.has(m.id) ? (further.get(m.id) ?? byId.get(m.id)!) : m)) }
}
