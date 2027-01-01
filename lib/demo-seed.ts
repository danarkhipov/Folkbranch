// A demo copy starts as an archive of the invented family with its owner already made: no setup screen, no sign-up.
import { randomBytes } from 'node:crypto'
import { getAuth } from './auth'
import { loadDemo } from './demo'
import { setSetting } from './ops/app-config'
import { hasUsers } from './ops/settings'
import { archiveEpoch } from './sync-server/epoch'
import { demoNames } from './demo-data/names-of'
import { LANGS, type Lang } from './languages'

/** The language of the family a copy starts with: DEMO_LANG, English unless it names another of the app's languages. */
export const demoLang = (): Lang => LANGS.find((l) => l === process.env.DEMO_LANG) ?? 'en'

export async function seedDemo() {
  if (hasUsers()) return
  const lang = demoLang()
  const w = demoNames(lang)
  const context = await getAuth().$context
  // The same stand-in address as an invited relative's: Better Auth wants one, and nobody can use it.
  const adapter = context.internalAdapter as unknown as { createUser(user: Record<string, unknown>): Promise<{ id: string }> }
  const owner = await adapter.createUser({ name: w.owner, email: `${randomBytes(9).toString('hex')}@invite.invalid`, emailVerified: false, role: 'owner', personId: null })
  setSetting('familyName', w.family)
  setSetting('language', lang)
  setSetting('assistantEnabled', '1')
  await loadDemo(owner.id, w.owner, lang)
  // Create the sync epoch before the first visitor races the graph request and live handshake.
  archiveEpoch()
}
