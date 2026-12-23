/** A tag with a text that may run over several lines. */
export function textLines(level: number, tag: string, text: string) {
  const [first, ...rest] = text.split('\n')
  return [`${level} ${tag} ${first}`, ...rest.map((l) => `${level + 1} CONT ${l}`)]
}

/** GEDCOM 5.5.1 caps physical lines at 255 characters; CONC keeps long title text intact. */
export function legacyTextLines(level: number, tag: string, text: string) {
  const out: string[] = []
  const chunk = (parts: string[], limit: number) => {
    let used = 0, value = ''
    while (parts.length) {
      const next = parts[0], width = next === '@' ? 2 : 1
      if (used + width > limit) break
      value += parts.shift()!
      used += width
    }
    return value
  }
  for (const line of textLines(level, tag, text)) {
    const match = line.match(/^(\d+) ([A-Z_][A-Z0-9_]*) (.*)$/)
    const encodedLength = match ? Array.from(line).length + (match[3].match(/@/g)?.length ?? 0) : 0
    if (!match || encodedLength <= 255) { out.push(line); continue }
    const lineLevel = Number(match[1]), lineTag = match[2]
    const parts = Array.from(match[3])
    const firstLimit = 255 - Array.from(`${lineLevel} ${lineTag} `).length
    out.push(`${lineLevel} ${lineTag} ${chunk(parts, firstLimit)}`)
    const continuationLevel = ['CONT', 'CONC'].includes(lineTag) ? lineLevel : lineLevel + 1
    const prefix = `${continuationLevel} CONC `
    const size = 255 - Array.from(prefix).length
    while (parts.length) out.push(`${prefix}${chunk(parts, size)}`)
  }
  return out
}

/** Finalize GEDCOM citations and escaped text for the selected standard. */
export function finishGedcom(out: string[], version: '5.5.1' | '7.0'): string {
  if (version === '7.0' || out.some((line) => /^\d+ SOUR /.test(line))) {
    // GEDCOM 7 citations point to source records. In 5.5.1, use the same form for
    // multiline titles because CONT is not legal under the legacy inline citation.
    const records = new Map<string, string>()
    let record = ''
    for (let i = 0; i < out.length; i++) {
      if (out[i].startsWith('0 ')) record = out[i]
      const match = out[i].match(/^(\d+) SOUR (.*)$/)
      if (!match || record === '0 HEAD') continue
      const continuation = out[i + 1]?.startsWith(`${Number(match[1]) + 1} CONT `)
      const maxLine = 255 - `${match[1]} SOUR `.length
      const escapedLength = Array.from(match[2]).length + (match[2].match(/@/g)?.length ?? 0)
      if (version !== '7.0' && !continuation && escapedLength <= maxLine && !/^@[^@]+@$/.test(match[2])) continue
      const level = Number(match[1]), parts = [match[2]]
      while (out[i + 1]?.startsWith(`${level + 1} CONT `)) parts.push(out.splice(i + 1, 1)[0].slice(`${level + 1} CONT `.length))
      const title = parts.join('\n')
      if (!records.has(title)) records.set(title, `@S${records.size + 1}@`)
      out[i] = `${level} SOUR ${records.get(title)}`
    }
    const trailer = out.pop()!
    for (const [title, ref] of records) out.push(`0 ${ref} SOUR`, ...(version === '7.0' ? textLines(1, 'TITL', title) : legacyTextLines(1, 'TITL', title)))
    out.push(trailer)
  }
  if (version === '7.0') {
    const pointers = new Set(['FAMC', 'FAMS', 'HUSB', 'WIFE', 'CHIL', 'ASSO', '_WITH', 'SOUR', 'SUBM'])
    const escaped = out.map((line) => {
      const m = line.match(/^(\d+)(?: (@[^@]+@))? ([A-Z_][A-Z0-9_]*)(?: (.*))?$/)
      if (!m || !m[4] || (pointers.has(m[3]) && /^@[^@]+@$/.test(m[4])) || !m[4].startsWith('@')) return line
      return `${m[1]}${m[2] ? ` ${m[2]}` : ''} ${m[3]} @${m[4]}`
    }).join('\n') + '\n'
    return `\uFEFF${escaped}`
  }
  const pointers = new Set(['FAMC', 'FAMS', 'HUSB', 'WIFE', 'CHIL', 'ASSO', 'SOUR', 'SUBM', '_WITH'])
  return out.map((line) => {
    const m = line.match(/^(\d+)(?: (@[^@]+@))? ([A-Z_][A-Z0-9_]*)(?: (.*))?$/)
    if (!m || !m[4] || (pointers.has(m[3]) && /^@[^@]+@$/.test(m[4]))) return line
    return `${m[1]}${m[2] ? ` ${m[2]}` : ''} ${m[3]} ${m[4].replace(/@/g, '@@')}`
  }).join('\n') + '\n'
}
