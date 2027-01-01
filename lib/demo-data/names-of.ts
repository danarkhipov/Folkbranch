// The name of a demo archive's owner and family in each language. Apart from the loader, so the browser demo's worker
// does not carry the whole family's text for it.
import { DEMO_NAMES } from './demo-names'
import type { Lang } from '../languages'

const OTHERS: Partial<Record<Lang, { owner: string; family: string }>> = {
  de: { owner: 'Demo-Besitzer', family: 'Whitlock' }, fr: { owner: 'Propriétaire de la démo', family: 'Whitlock' }, it: { owner: 'Proprietario della demo', family: 'Whitlock' },
  'pt-BR': { owner: 'Dono da demonstração', family: 'Whitlock' }, pl: { owner: 'Właściciel demo', family: 'Whitlockowie' }, uk: { owner: 'Власник демо', family: 'Вітлоки' },
}
export const demoNames = (lang: Lang) => OTHERS[lang] ?? DEMO_NAMES[lang === 'ru' ? 'ru' : 'en']
