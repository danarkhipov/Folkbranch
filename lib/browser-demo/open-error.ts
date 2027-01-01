import { DEMO_WORDS, type DemoLang } from './words'

/** Some browser profiles refuse OPFS, including certain private browsing environments. */
export function storageOpenStatus(error: unknown): number | undefined {
  const name = (error as { name?: unknown } | null)?.name
  return name === 'UnknownError' || name === 'NotAllowedError' || name === 'SecurityError' ? 503 : undefined
}

export const storageUnavailableMessage = (language: DemoLang) => DEMO_WORDS[language].storage
