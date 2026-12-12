// The owner's keys to AI services, one per service, kept encrypted in one place. Each function (the assistant,
// speech recognition) then picks a service and a model from what is here, so a key is pasted once however many
// functions use it. Face services keep their own keys: they are not language models and sign their requests.
import { seal, unseal } from '../sealed'
import { getSetting, setSetting } from '../ops/settings'

export const SERVICES = ['openrouter', 'anthropic', 'openai', 'google', 'yandex', 'cloudru', 'deepseek', 'moonshot', 'groq', 'mistral', 'siliconflow'] as const
export type Service = (typeof SERVICES)[number]
/** `baseUrl` is only for a provider the owner added: the key is bound to the address it was saved with, and is read for no other. */
export interface KeyEntry { key: string; folder?: string; baseUrl?: string; addedAt: number }
type Vault = Record<string, KeyEntry>

const SETTING = 'aiKeys'
const purpose = 'ai-keys'

/** Keys saved before this list existed: the assistant's, and the speech service's own. Read once into the list. */
function fromOldPlaces(): Vault {
  const out: Vault = {}
  const agent = getSetting('agentProvider') as Service | null
  const sealed = getSetting('agentKey')
  const key = sealed ? unseal(sealed, 'provider-key') : null
  if (agent && key) out[agent] = { key, folder: getSetting('agentFolder') ?? undefined, addedAt: Date.now() }
  try {
    const stt = getSetting('sttConfig')
    const cfg = stt ? (JSON.parse(unseal(stt, 'stt-key') ?? 'null') as { provider?: string; key?: string } | null) : null
    if (cfg?.key && cfg.provider && cfg.provider !== 'custom' && !out[cfg.provider as Service]) out[cfg.provider as Service] = { key: cfg.key, addedAt: Date.now() }
  } catch {
    // An unreadable speech setup has no key to carry over.
  }
  return out
}

function carryOver(): Vault {
  const old = fromOldPlaces()
  setSetting(SETTING, seal(JSON.stringify(old), purpose))
  // The old copy stays where the previous version reads it, so going back after an update still answers.
  // It is dropped as soon as it stops matching the list (see dropOldCopy).
  return old
}

export function readKeys(): Vault {
  const sealed = getSetting(SETTING)
  if (sealed === null) return carryOver()
  try {
    const text = unseal(sealed, purpose)
    if (text === null) throw new Error('unreadable')
    return JSON.parse(text) as Vault
  } catch {
    // A list that cannot be read (the server's secret changed, or the value is damaged) stays exactly as it is: it may
    // open again with the old secret. Meanwhile the old places still holding a key are used, and nothing is written.
    console.error('ai keys: the list of keys could not be read')
    return fromOldPlaces()
  }
}

/** True when keys are stored but cannot be opened: the owner enters them again, or restores the old secret. */
export function keysUnreadable() {
  const sealed = getSetting(SETTING)
  return sealed !== null && sealed !== '' && unseal(sealed, purpose) === null
}

export const vaultKey = (s: string): KeyEntry | null => readKeys()[s] ?? null

/** The previous version's copy of the assistant's key, once it no longer matches what the list holds. */
export function dropOldCopy() {
  for (const k of ['agentKey', 'agentFolder']) setSetting(k, '')
}

export function writeKey(s: string, entry: Omit<KeyEntry, 'addedAt'> | null) {
  // Entering a key over a list that cannot be opened replaces it; the old blob is kept aside, so an old secret can still recover it.
  if (keysUnreadable() && !getSetting('aiKeysUnreadable')) setSetting('aiKeysUnreadable', getSetting(SETTING) as string)
  const v = readKeys()
  if (getSetting('agentProvider') === s && getSetting('agentKey')) dropOldCopy()
  if (entry) v[s] = { ...entry, addedAt: v[s]?.addedAt ?? Date.now() }
  else delete v[s]
  setSetting(SETTING, seal(JSON.stringify(v), purpose))
}
