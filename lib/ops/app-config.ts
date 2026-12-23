import { assistantShown } from '../assistant-pref'
import { AsyncLocalStorage } from 'node:async_hooks'
import { formatDate, formatDateRange, isDateFormat, localiseDates, type DateFormat, type DateStyle } from '../dates-format'
import { eq } from 'drizzle-orm'
import { getDb, schema } from '../db'
import { translate, type Options } from '../i18n'
import { isLang, viewerLang } from '../languages'
import type { Lang } from '../types'

/** English unless the archive chose another language, so a place with no answer yet reads in English. */
export const archiveLang = (): Lang => { const l = getSetting('language'); return isLang(l) ? l : 'en' }

/** A label in the archive's language, for summaries written on the server. */
export const say = (key: string) => translate(archiveLang(), key)

/** The viewer's language of the request being handled, when one is. */
const viewerStore = new AsyncLocalStorage<Lang>()

/** The viewer's language of the request being handled; the archive's when there is no request. */
export const viewerLangNow = (): Lang => viewerStore.getStore() ?? archiveLang()

/** A message for the person reading it, in their language rather than the archive's. */
export const tell = (key: string, options?: Options) => translate(viewerLangNow(), key, options)

/** Runs a handler with the viewer's language at hand, so its messages come back in it. */
export const withViewerLang = <T>(lang: Lang, run: () => T): T => viewerStore.run(lang, run)

/** The language those headers name: the cookie, then the browser, then the archive's. */
export const langOfRequest = (h: { get(name: string): string | null }): Lang => viewerLang(h.get('cookie'), h.get('accept-language'), archiveLang())

export function getSetting(key: string): string | null {
  return getDb().select().from(schema.settings).where(eq(schema.settings.key, key)).get()?.value ?? null
}

export function setSetting(key: string, value: string) {
  getDb().insert(schema.settings).values({ key, value }).onConflictDoUpdate({ target: schema.settings.key, set: { value } }).run()
}

// ── How dates are shown ────────────────────────────────────────────────────────────────────────────────
// What is stored is ISO whatever is chosen here. The archive has a default (the owner's), and each person may keep a
// style of their own, so relatives in different countries read their own. The setting is saved under `dateFormat` and,
// for a person, `dateFormat:<user id>`.

/** The owner's choice for the whole archive; `auto` follows each reader's language. */
export const archiveDateFormat = (): DateFormat => { const v = getSetting('dateFormat'); return isDateFormat(v) ? v : 'auto' }

/** A person's own choice, or null when they follow the archive's. */
export const personalDateFormat = (userId: string | null | undefined): DateFormat | null => {
  if (!userId) return null
  const v = getSetting(`dateFormat:${userId}`)
  return isDateFormat(v) ? v : null
}

/** Saves a person's own choice; null goes back to the archive's. */
export function setPersonalDateFormat(userId: string, format: DateFormat | null) {
  if (format) setSetting(`dateFormat:${userId}`, format)
  else getDb().delete(schema.settings).where(eq(schema.settings.key, `dateFormat:${userId}`)).run()
}

// ── The AI assistant on a person's screen ──────────────────────────────────────────────────────────────
// A preference of the interface, per person: `assistantUi:<user id>` holds '0' when they switched the assistant off. No
// row means shown. Nothing else reads it: the assistant's own endpoints, MCP and the REST API work whatever it says.

/** Whether this person's screen shows the assistant (the default). */
export const assistantShownFor = (userId: string | null | undefined): boolean => !userId || assistantShown(getSetting(`assistantUi:${userId}`))

/** Saves a person's choice; switching it back on removes the row, as if they had never chosen. */
export function setAssistantShownFor(userId: string, on: boolean) {
  if (on) getDb().delete(schema.settings).where(eq(schema.settings.key, `assistantUi:${userId}`)).run()
  else setSetting(`assistantUi:${userId}`, '0')
}

/** What a person reads dates in: their own choice, else the archive's. */
export const effectiveDateFormat = (userId: string | null | undefined): DateFormat => personalDateFormat(userId) ?? archiveDateFormat()

const viewerDates = new AsyncLocalStorage<DateFormat>()

/** Runs a handler with the format of the person it answers, so the texts it writes for them read in it. */
export const withViewerDates = <T>(userId: string | null | undefined, run: () => T): T => viewerDates.run(effectiveDateFormat(userId), run)

/** Runs something with dates written in one format whoever reads them: what is stored for later is written in ISO. */
export const withDateFormat = <T>(format: DateFormat, run: () => T): T => viewerDates.run(format, run)

/** How the request being handled reads dates: the viewer's format and language, else the archive's. */
export const dateStyleNow = (): DateStyle => ({ format: viewerDates.getStore() ?? archiveDateFormat(), lang: viewerLangNow() })

/** A stored date in the words of the request being handled. */
export const sayDate = (value: string): string => { const s = dateStyleNow(); return formatDate(value, s.lang, { format: s.format }) }

/** A stored text with the dates in it written as the request being handled reads them. */
export const localDates = (text: string): string => localiseDates(text, dateStyleNow())

/** Two stored dates in the words of the request being handled (`1941–1944`, `04.05.1941 – 01.06.1944`); the open end of a range is `from –`. */
export const sayRange = (from: string | undefined, to: string | undefined): string => {
  const s = dateStyleNow()
  const a = from ?? '', b = to ?? ''
  return a && !b ? `${formatDate(a, s.lang, { format: s.format })}–` : formatDateRange(a, b, s.lang, { format: s.format })
}
