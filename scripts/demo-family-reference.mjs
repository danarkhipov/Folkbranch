// Run from the project root with Node 24 after editing the fictional family.
import { writeFileSync } from 'node:fs'
import { DEMO_FAMILY as family } from '../lib/demo-data/demo-family.ts'
import { PORTRAIT_YEARS as years } from '../lib/demo-data/demo-portraits.ts'

const people = new Map(family.people.map(p => [p.key, p]))
const parents = p => [p.father, p.mother].filter(Boolean)
const generation = p => 1 + Math.max(0, ...parents(p).map(key => generation(people.get(key))))
const link = key => {
  const { given, surname } = people.get(key).names.ru
  return `[${given} ${surname}](#${key})`
}
const lines = [
  '# Семья Соколовых · The Whitlocks',
  '',
  'Общая вымышленная семья приложения, демо и лендингов. Отправная точка — ' + link(family.root) +
    '. В английской, испанской и каталонской версиях у тех же людей английские имена. Ссылки ведут к родственникам внутри этого справочника.',
  '',
  'На лендинге можно показать отдельную ветку. Сохраняйте ключи, лица, даты и родство из полной семьи. ' +
    '[Правила генерации портретов](../scripts/demo-portraits/README.md) · [Данные](../lib/demo-data/demo-family.ts) · [Годы снимков](../lib/demo-data/demo-portraits.ts).',
  '',
  '## Ветки семьи',
  '',
]
for (const u of family.unions) {
  const children = family.people.filter(p => parents(p).includes(u.a) && parents(p).includes(u.b))
  const list = children.map(p => link(p.key) + (p.parentKind === 'adopted' ? ' (усыновление)' : ''))
  const end = u.endDate ? `–${u.endDate} (${u.endKind === 'divorce' ? 'развод' : 'смерть супруга'})` : ''
  lines.push(`- ${link(u.a)} и ${link(u.b)} (${u.date || 'дата неизвестна'}${end}) — ${list.join(', ') || 'общие дети не указаны'}.`)
}
for (const depth of new Set(family.people.map(generation).sort())) {
  lines.push('', `## Поколение ${depth}`, '', '| Ключ | Имя | Name | Годы жизни | Родители | Снимок |', '|---|---|---|---|---|---|')
  for (const p of family.people.filter(person => generation(person) === depth)) {
    const { ru, en } = p.names
    const rel = parents(p).map(link).join(', ') || '—'
    lines.push(`| <a id="${p.key}"></a>${p.key} | ${[ru.given, ru.patronymic, ru.surname].filter(Boolean).join(' ')} | ${en.given} ${en.surname} | ${p.birth}–${p.death} | ${rel}${p.parentKind === 'adopted' ? ' (приёмные)' : ''} | [${years[p.key]}](../scripts/demo-portraits/${p.key}.webp) |`)
  }
}
writeFileSync('docs/DEMO-FAMILY.ru.md', lines.join('\n') + '\n')
