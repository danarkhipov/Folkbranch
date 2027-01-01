// "Allow without further asking": how many ordinary edits the assistant may still make in one conversation without asking.
// The server counts. The browser holds only the number of the conversation, given out here with its first answer: it can
// neither add to the count nor start it again by sending something else. A conversation this server does not know (from an
// older version, long ago, or made up) has none left, and every edit in it is asked about.
import { randomBytes } from 'node:crypto'
import type { UIMessage } from 'ai'
import { getSetting, setSetting } from '../ops/app-config'

export const UNASKED_EDITS = 3
const KEY = 'assistantUnasked'
const MAX_KEPT = 300

export interface Unasked { id?: string; left: () => number; spend: () => void }
type Kept = [id: string, userId: string, used: number]

const kept = (): Kept[] => { try { return JSON.parse(getSetting(KEY) ?? '[]') } catch { return [] } }

/** A count of its own, for one answer outside any conversation. */
export function unaskedHere(): Unasked {
  let used = 0
  return { left: () => UNASKED_EDITS - used, spend: () => { used++ } }
}

export function unaskedIn(userId: string, messages: UIMessage[]): Unasked {
  const answers = messages.filter((m) => m.role === 'assistant')
  const named = new Set(answers.map((m) => (m.metadata as { conversation?: unknown } | undefined)?.conversation))
  let id: string | undefined
  if (!answers.length) {
    id = randomBytes(12).toString('base64url')
    setSetting(KEY, JSON.stringify([...kept(), [id, userId, 0]].slice(-MAX_KEPT)))
  } else if (named.size === 1) id = kept().find(([k, who]) => named.has(k) && who === userId)?.[0]
  return {
    id,
    left: () => Math.max(0, UNASKED_EDITS - (kept().find(([k]) => k === id)?.[2] ?? UNASKED_EDITS)),
    spend: () => setSetting(KEY, JSON.stringify(kept().map(([k, who, used]) => [k, who, k === id ? used + 1 : used]))),
  }
}
