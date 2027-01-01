// Names, in each language.
import type { Lang } from '../../../lib/demo-data/demo-family-types'
import { FEMALE_END, LANGS, MALE_END, PATRONYMICS, feminine, formerSpouses, make, marriedTo, personBy, type LangRule, type Problem, type Rule } from './model'

// ---- Names -------------------------------------------------------------------------------------

export const namesRequired: LangRule = (c, lang) => {
  const out: Problem[] = []
  for (const p of c.data.people) {
    const n = p.names[lang]
    if (!n.given) out.push(make('names-required', 'error', [p.key], `${p.key} has no ${lang} given name`, lang))
    if (!n.surname && !n.nick) out.push(make('names-required', 'error', [p.key], `${p.key} has no ${lang} surname (a nickname may stand in for it)`, lang))
  }
  for (const pl of c.data.places) {
    if (!pl.names[lang].name) out.push(make('names-required', 'error', [pl.key], `place ${pl.key} has no ${lang} name`, lang))
  }
  return out
}
export const duplicates: LangRule = (c, lang) => {
  const out: Problem[] = []
  const seen = new Map<string, string>()
  for (const p of c.data.people) {
    const n = p.names[lang]
    if (!n.given || !n.surname || !p.birth) continue
    const id = `${n.given} ${n.surname} ${p.birth}`
    const other = seen.get(id)
    if (other) out.push(make('duplicates', 'error', [other, p.key], `${other} and ${p.key} are both ${n.given} ${n.surname}, born ${p.birth}`, lang))
    else seen.set(id, p.key)
  }
  return out
}
/** Both languages carry the same things: a name, a note or a caption is filled in both or in neither. */
export const parity: Rule = (c) => {
  const out: Problem[] = []
  const check = (keys: string[], what: string, values: Record<Lang, string>) => {
    for (const lang of LANGS) {
      const other: Lang = lang === 'ru' ? 'en' : 'ru'
      if (values[lang] === '' && values[other] !== '') out.push(make('parity', 'error', keys, `${what} of ${keys[0]} is filled in ${other} but empty in ${lang}`, lang))
    }
  }
  for (const p of c.data.people) {
    check([p.key], 'given name', { en: p.names.en.given, ru: p.names.ru.given })
    check([p.key], 'surname', { en: p.names.en.surname, ru: p.names.ru.surname })
  }
  for (const pl of c.data.places) check([pl.key], 'place name', { en: pl.names.en.name, ru: pl.names.ru.name })
  for (const f of c.data.facts) check([f.person], `note of ${f.kind} ${f.date}`, f.note)
  for (const photo of c.data.photos ?? []) {
    check([photo.id], 'occasion', photo.occasion)
    check([photo.id], 'caption', photo.caption)
  }
  return out
}
export const enSurnames: LangRule = (c, lang) => {
  if (lang === 'ru') return []
  const out: Problem[] = []
  for (const p of c.data.people) {
    if (p.sex !== 'F') continue
    const n = p.names.en
    const husband = marriedTo(c, p)
    const father = personBy(c, p.father)
    const fatherSurname = father ? father.names.en.surname : ''
    if (husband && husband.names.en.surname && n.surname !== husband.names.en.surname) {
      const former = formerSpouses(c, p, husband).some((s) => s.names.en.surname === n.surname)
      if (former) out.push(make('en-wife-surname', 'warn', [p.key, husband.key], `${p.key} is married to ${husband.key} but keeps a former husband's surname ${n.surname}`, 'en'))
      else out.push(make('en-wife-surname', 'error', [p.key, husband.key], `${p.key} is married to ${husband.key}; surname should be ${husband.names.en.surname}, not ${n.surname}`, 'en'))
    }
    if (fatherSurname && husband) {
      if (!n.maiden) out.push(make('en-wife-surname', 'warn', [p.key, father?.key ?? ''], `${p.key} has no maiden name; her father's surname is ${fatherSurname}`, 'en'))
      else if (n.maiden !== fatherSurname) out.push(make('en-wife-surname', 'error', [p.key, father?.key ?? ''], `maiden name of ${p.key} should be ${fatherSurname}, her father's, not ${n.maiden}`, 'en'))
    }
    if (fatherSurname && !husband && n.surname !== fatherSurname) {
      out.push(make('en-wife-surname', 'error', [p.key, father?.key ?? ''], `unmarried ${p.key} should carry her birth surname ${fatherSurname}, not ${n.surname}`, 'en'))
    }
  }
  return out
}
/** A man carries his birth father's surname. Adopted children keep the names they were given, so they are left out. */
export const enMaleSurname: LangRule = (c, lang) => {
  if (lang === 'ru') return []
  const out: Problem[] = []
  for (const p of c.data.people) {
    if (p.sex !== 'M' || p.parentKind !== 'birth') continue
    const father = personBy(c, p.father)
    if (!father || !father.names.en.surname || p.names.en.surname === father.names.en.surname) continue
    out.push(make('en-male-surname', 'error', [p.key, father.key], `${p.key}'s surname should be ${father.names.en.surname}, his birth father's, not ${p.names.en.surname}`, 'en'))
  }
  return out
}
export const enNoPatronymic: LangRule = (c, lang) => {
  if (lang === 'ru') return []
  return c.data.people
    .filter((p) => Boolean(p.names.en.patronymic))
    .map((p) => make('en-no-patronymic', 'error', [p.key], `${p.key} has an English patronymic, which English names do not carry`, 'en'))
}
export const ruEndings: LangRule = (c, lang) => {
  if (lang !== 'ru') return []
  const out: Problem[] = []
  for (const p of c.data.people) {
    const n = p.names.ru
    if (p.sex === 'M' && FEMALE_END.test(n.surname) && !MALE_END.test(n.surname)) {
      out.push(make('ru-endings', 'error', [p.key], `${p.key} is a man with the female surname ${n.surname}`, 'ru'))
    }
    const husband = marriedTo(c, p)
    if (p.sex === 'F' && husband && husband.names.ru.surname) {
      const want = feminine(husband.names.ru.surname)
      if (n.surname !== want) {
        const former = formerSpouses(c, p, husband).some((s) => s.names.ru.surname && feminine(s.names.ru.surname) === n.surname)
        if (former) out.push(make('ru-endings', 'warn', [p.key, husband.key], `${p.key} is married to ${husband.key} but keeps a former husband's surname ${n.surname}`, 'ru'))
        else out.push(make('ru-endings', 'error', [p.key, husband.key], `${p.key} is married to ${husband.key}; surname should be ${want}, not ${n.surname}`, 'ru'))
      }
    }
    const father = personBy(c, p.father)
    if (!father || !father.names.ru.surname) continue
    const want = p.sex === 'M' ? father.names.ru.surname : feminine(father.names.ru.surname)
    if (p.sex === 'F' && husband) {
      if (!n.maiden) out.push(make('ru-endings', 'warn', [p.key, father.key], `${p.key} has no maiden name; from father ${father.key} it is ${want}`, 'ru'))
      else if (n.maiden !== want) out.push(make('ru-endings', 'error', [p.key, father.key], `maiden name of ${p.key} should be ${want}, not ${n.maiden}`, 'ru'))
    } else if (n.surname !== want) {
      out.push(make('ru-endings', 'error', [p.key, father.key], `${p.key}'s surname should be ${want} (from father ${father.key}), not ${n.surname}`, 'ru'))
    }
  }
  return out
}
export const ruPatronymic: LangRule = (c, lang) => {
  if (lang !== 'ru') return []
  const out: Problem[] = []
  for (const p of c.data.people) {
    const pat = p.names.ru.patronymic ?? ''
    if (!pat) {
      out.push(make('ru-patronymic', 'error', [p.key], `${p.key} has no Russian patronymic`, 'ru'))
      continue
    }
    const father = personBy(c, p.father)
    if (!father) continue
    const stem = PATRONYMICS.get(father.names.ru.given)
    if (!stem) {
      out.push(make('ru-patronymic', 'warn', [p.key, father.key], `no patronymic known for the name ${father.names.ru.given} of ${father.key}; ${p.key}'s ${pat} is not checked`, 'ru'))
      continue
    }
    const want = p.sex === 'F' ? stem.f : stem.m
    if (pat !== want) out.push(make('ru-patronymic', 'error', [p.key, father.key], `${p.key}'s patronymic should be ${want} (from father ${father.key}), not ${pat}`, 'ru'))
  }
  return out
}
