// Strip control and directional overrides before any operation is applied.
const HIDDEN_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u061C\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g
export function cleanText<T>(value: T): T {
  if (typeof value === 'string') return value.replace(HIDDEN_CHARS, '') as T
  if (Array.isArray(value)) return value.map(cleanText) as T
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, cleanText(v)])) as T
  return value
}
