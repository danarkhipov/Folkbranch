// Characters that change how text is drawn or hide in it: direction overrides (a name that reads backwards or shows as
// another), zero-width marks and control codes. Joiners stay: some scripts need them. Taken out at every door text comes in by.
const HIDDEN_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u061C\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g
export function cleanText<T>(value: T): T {
  if (typeof value === 'string') return value.replace(HIDDEN_CHARS, '') as T
  if (Array.isArray(value)) return value.map(cleanText) as T
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, cleanText(v)])) as T
  return value
}

/** What a page sent, for the routes that write without `dispatch`. A password stays as it was typed: it is asked for again elsewhere, and must match. */
export function cleanBody<T>(body: T): T {
  const clean = cleanText(body)
  if (body && typeof body === 'object' && 'password' in body) (clean as { password: unknown }).password = body.password
  return clean
}
