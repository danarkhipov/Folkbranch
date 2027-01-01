// All the demo's words in one place. Each part is written by its own worker in its own file; a person key in two parts is refused.
import { TEXTS_A } from './demo-text-a'
import { TEXTS_B } from './demo-text-b'
import { TEXTS_C } from './demo-text-c'
import { TEXTS_STORIES } from './demo-text-stories'
import type { Texts } from './demo-text-types'

function merge(...parts: Texts[]): Texts {
  const out: Texts = {}
  for (const part of parts)
    for (const [key, text] of Object.entries(part)) {
      if (key in out) throw new Error(`the demo text of ${key} is written twice`)
      out[key] = text
    }
  return out
}

export const TEXTS: Texts = merge(TEXTS_A, TEXTS_B, TEXTS_C, TEXTS_STORIES)
