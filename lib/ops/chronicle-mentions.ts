// A default mention follows a renamed card; an author's custom label may carry grammar and stays as written.
import { getDb, schema } from '../db'
import type { Changes } from './core'
import { sql } from 'drizzle-orm'

export function mapChronicleStrings(value: unknown, map: (text: string) => string): unknown {
  if (typeof value === 'string') return map(value)
  if (Array.isArray(value)) return value.map((item) => mapChronicleStrings(item, map))
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mapChronicleStrings(item, map)]))
  return value
}

export function replaceDefaultMention(value: unknown, personId: string, before: string, after: string): unknown {
  if (!before || !after || before === after || before.includes(']') || after.includes(']')) return value
  const from = `[@${before}](person:${personId})`, to = `[@${after}](person:${personId})`
  return mapChronicleStrings(value, (text) => text.replaceAll(from, to))
}

export function renameChronicleMentions(c: Changes, personId: string, before: string, after: string) {
  if (!before || !after || before === after || before.includes(']') || after.includes(']')) return
  const t = schema.chronicle
  const marker = `person:${personId})`, escaped = '\\u'
  const rows = getDb().select({ id: t.id, title: t.title, body: t.body, people: t.people, updatedAt: t.updatedAt }).from(t)
    .where(sql`instr(${t.title}, ${marker}) > 0 or instr(${t.body}, ${marker}) > 0 or instr(${t.people}, ${marker}) > 0
      or instr(${t.title}, ${escaped}) > 0 or instr(${t.body}, ${escaped}) > 0 or instr(${t.people}, ${escaped}) > 0`).all()
  for (const row of rows) {
    const patch: Record<string, string | number> = {}
    try {
      for (const field of ['title', 'body', 'people'] as const) {
        const parsed: unknown = JSON.parse(row[field])
        const beforeJson = JSON.stringify(parsed), afterJson = JSON.stringify(replaceDefaultMention(parsed, personId, before, after))
        if (beforeJson !== afterJson) patch[field] = afterJson
      }
    } catch {
      // A damaged entry stays untouched and cannot make an unrelated card uneditable.
      continue
    }
    if (Object.keys(patch).length) c.update('chronicle', row.id, { ...patch, updatedAt: Math.max(Date.now(), row.updatedAt + 1) })
  }
}
