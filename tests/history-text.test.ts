// The history says what happened in words, including for entries written before it learned to.
import { describe, expect, it } from 'vitest'
import { changeDetails, changeKind, readableSummary } from '../lib/ops/history-text'

const names = (id: string) => ({ a: 'Анна', b: 'Борис' })[id] ?? 'Без названия'
const relation = { table: 'parentChild', id: 'r', before: { parentId: 'a', childId: 'b', kind: 'birth', certainty: 'family' }, after: { parentId: 'a', childId: 'b', kind: 'adopted', certainty: 'documented' } }

describe('the history in words', () => {
  it('names a chronicle entry by its title or its dates, never by its stored key', () => {
    const row = (title: unknown) => ({ table: 'chronicle', id: 'c', before: null, after: { key: 'mill-fire', title: JSON.stringify(title), dateFrom: '1911', dateTo: '1912' } })
    expect(readableSummary('Chronicle: mill-fire', [row({ ru: 'Пожар на мельнице', en: 'Mill fire' })], names)).toBe('Хроника: Пожар на мельнице')
    expect(readableSummary('Chronicle: mill-fire', [row({})], names)).toBe('Хроника: 1911–1912')
    expect(readableSummary('Chronicle: mill-fire', [], names)).toBe('Хроника: mill-fire')
    const gone = { table: 'chronicle', id: 'c', before: { key: 'mill-fire', title: JSON.stringify({ ru: 'Пожар на мельнице' }) }, after: null }
    expect(readableSummary('Delete chronicle: mill-fire', [gone], names)).toBe('Удалить: Хроника «Пожар на мельнице»')
  })

  it('says which way a relationship line runs in the reader\'s words, never as the stored word', () => {
    const tie = (direction: string) => ({ table: 'ties', id: 't', before: { aId: 'a', bId: 'b', kind: 'love', direction }, after: null })
    const both = changeDetails([{ ...tie('mutual'), before: null, after: tie('mutual').before }], names)
    expect(both).toContainEqual({ label: 'Направление', before: null, after: 'В обе стороны' })
    const way = changeDetails([{ ...tie('forward'), before: null, after: tie('forward').before }], names)
    expect(way.find((d) => d.label === 'Направление')!.after).toBe('От: Анна, к: Борис')
    expect(JSON.stringify([both, way])).not.toMatch(/mutual|forward|Both ways/)
  })

  it('names the people in a changed relation instead of showing raw values', () => {
    expect(readableSummary('Связь: adopted, documented', [relation], names)).toBe('Изменено родство: Анна — Борис')
    expect(readableSummary('Связь: ?', [relation], names)).toBe('Изменено родство: Анна — Борис')
    expect(readableSummary('Связь:', [], names)).toBe('Изменено родство')
  })

  it('reads as what happened, not as a command, in either language of the day', () => {
    expect(readableSummary('Добавить: Тест', [], names)).toBe('Добавлен человек: Тест')
    expect(readableSummary('Add: Test', [], names)).toBe('Добавлен человек: Test')
    expect(readableSummary('Удалить человека: Тест', [], names)).toBe('Удалён человек: Тест')
  })

  it('says what a rollback took back', () => {
    expect(readableSummary('Отменено', [], names, 'Добавлен человек: Тест')).toBe('Отменено: Добавлен человек: Тест')
  })

  it('marks a new link as new', () => {
    expect(readableSummary('Анна — Борис', [{ table: 'unions', id: 'u', before: null, after: { aId: 'a', bId: 'b' } }], names)).toBe('Новая связь: Анна — Борис')
  })

  it('keeps complete text in display fields while hiding raw structured values', () => {
    const page = 'длинный текст '.repeat(100)
    const details = changeDetails([{ table: 'persons', id: 'p', before: { birthDate: '1900', birthPlace: page, facts: '[]' }, after: { birthDate: '1901', birthPlace: 'Тула', facts: '["x"]' } }])
    expect(details.find((d) => d.label === 'Рождение')).toEqual({ label: 'Рождение', before: '1900', after: '1901' })
    expect(details.find((d) => d.label === 'Место рождения')!.before).toBe(page)
    expect(details.find((d) => d.label === 'Факты')).toEqual({ label: 'Факты', before: null, after: null })
    expect(changeDetails([relation])[0]).toEqual({ label: 'Родство', before: 'родной, со слов семьи', after: 'приёмный, по документу' })
  })
})

describe('a relationship line in the details', () => {
  const tie = (before: Record<string, unknown> | null, after: Record<string, unknown> | null) => ({ table: 'ties', id: 't', before, after })

  it('keeps only what the first line does not say: no names, no kind, the way in words, the note last', () => {
    const d = changeDetails([tie(null, { aId: 'a', bId: 'b', kind: 'conflict', direction: 'mutual', dateFrom: '1917', note: 'Спорили о наследстве мастерской' })], names)
    expect(d).toEqual([{ label: 'Направление', before: null, after: 'В обе стороны' }, { label: 'Годы', before: null, after: expect.stringContaining('1917') }, { label: 'Заметка', before: null, after: 'Спорили о наследстве мастерской' }])
    const forward = changeDetails([tie(null, { aId: 'a', bId: 'b', kind: 'conflict', direction: 'forward' })], names)
    expect(forward).toEqual([{ label: 'Направление', before: null, after: 'От: Анна, к: Борис' }])
    expect(JSON.stringify([d, forward])).not.toMatch(/[→↔]/u)
  })

  it('shows a changed line as the field before and after', () => {
    expect(changeDetails([tie({ aId: 'a', bId: 'b', kind: 'conflict', note: 'старое' }, { aId: 'a', bId: 'b', kind: 'conflict', note: 'новое' })], names)).toEqual([{ label: 'Заметка', before: 'старое', after: 'новое' }])
  })
})

describe('what an entry was about, for its icon', () => {
  const person = (before: Record<string, unknown> | null, after: Record<string, unknown> | null, id = 'p') => ({ table: 'persons', id, before, after })

  it('a person who came or went outweighs the links and pages that went with them', () => {
    expect(changeKind([person(null, { givenName: 'Анна' }), { table: 'parentChild', id: 'r', before: null, after: { parentId: 'a', childId: 'p' } }])).toBe('person-added')
    expect(changeKind([{ table: 'pages', id: 'g', before: { title: 'x' }, after: null }, person({ givenName: 'Анна' }, null)])).toBe('person-removed')
    expect(changeKind([person(null, { givenName: 'Анна' }), person(null, { givenName: 'Борис' }, 'q')])).toBe('people')
  })

  it('tells an edited card from one whose markers alone changed, and several cards from one', () => {
    expect(changeKind([person({ birthDate: '1900', markers: '[]' }, { birthDate: '1901', markers: '[]' })])).toBe('person')
    expect(changeKind([person({ birthDate: '1900', markers: '[]' }, { birthDate: '1900', markers: '[{"kind":"twin"}]' })])).toBe('marker')
    expect(changeKind([person({ surname: 'А' }, { surname: 'Б' }), person({ surname: 'А' }, { surname: 'Б' }, 'q')])).toBe('people')
  })

  it('names the rest by the table it touched, the card first when it is among them', () => {
    expect(changeKind([relation])).toBe('relation')
    expect(changeKind([{ table: 'mediaTags', id: 't', before: null, after: { personId: 'a' } }])).toBe('photo')
    expect(changeKind([{ table: 'chronicle', id: 'c', before: { text: 'А' }, after: { text: 'Б' } }, person({ givenName: 'А' }, { givenName: 'Б' })])).toBe('person')
    expect(changeKind([{ table: 'places', id: 'x', before: null, after: { name: 'Тула' } }])).toBe('place')
    expect(changeKind([{ table: 'something new', id: 'x', before: null, after: {} }])).toBe('other')
    expect(changeKind([])).toBe('other')
  })
})

describe('page edits', () => {
  const content = (...lines: string[]) => JSON.stringify(lines.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })))
  const details = (before: object, after: object) => changeDetails([{ table: 'pages', id: 'page', before: { ...before }, after: { ...after } }])

  it('shows the edited paragraph without its unchanged neighbours', () => {
    expect(details({ content: content('Начало', 'Жил в Туле', 'Конец') }, { content: content('Начало', 'Жил в Москве', 'Конец') }))
      .toEqual([{ label: 'Изменён абзац', before: 'Жил в Туле', after: 'Жил в Москве', prose: true }])
  })

  it('distinguishes an insertion from a missing previous snapshot', () => {
    const after = { content: content('Первый', 'Второй') }
    expect(details({ content: content('Второй') }, after)).toEqual([{ label: 'Добавлен абзац', before: null, after: 'Первый', prose: true }])
    expect(details({}, after)).toEqual([{ label: 'текст', before: null, after: 'Первый\nВторой', prose: true }])
    expect(details({}, { content: 'invalid' })).toEqual([])
    expect(readableSummary('Анна: «Биография»', [], names)).toBe('Анна: «Биография»')
  })
})

it('keeps the changed fields of stories, photographs and marriages separate from other stored metadata', () => {
  expect(changeDetails([
    { table: 'stories', id: 's', before: { body: 'Село', createdBy: 'x' }, after: { body: 'Город', createdBy: 'y' } },
    { table: 'media', id: 'm', before: { caption: 'Лето' }, after: { caption: 'Осень' } },
    { table: 'unions', id: 'u', before: { startDate: '1910' }, after: { startDate: '1911' } },
  ])).toEqual([
    { label: 'текст', before: 'Село', after: 'Город', prose: true },
    { label: 'Подпись', before: 'Лето', after: 'Осень', prose: true },
    { label: 'Начальная дата', before: '1910', after: '1911', prose: false },
  ])
})

it('tells a change to a participant or an extra field even when the event itself stays the same', () => {
  const row = (role: string, height: string) => ({ facts: JSON.stringify([{ kind: 'Record', fields: { Height: height }, people: [{ role, name: 'Eva', personId: 'private-id' }] }]) })
  const detail = changeDetails([{ table: 'persons', id: 'a', before: row('Witness', '170'), after: row('Participant', '171') }])[0]
  expect(detail.before).toContain('170')
  expect(detail.before).toContain('Witness: Eva')
  expect(detail.after).toContain('171')
  expect(detail.after).toContain('Participant: Eva')
  expect(JSON.stringify(detail)).not.toContain('private-id')
})

it('shows another occurrence of a fact and a changed transcription under the same source title', () => {
  const event = { kind: 'Occupation', note: 'Writer' }
  const row = (facts: typeof event[], transcription: string) => ({
    facts: JSON.stringify(facts), sources: JSON.stringify([{ title: 'Book', transcription }]),
  })
  const details = changeDetails([{ table: 'persons', id: 'a', before: row([event], 'Ada'), after: row([event, event], 'Eva') }])
  expect(details).toContainEqual(expect.objectContaining({ before: null, after: 'Occupation (Writer)' }))
  expect(details).toContainEqual(expect.objectContaining({ before: 'Book · Ada', after: 'Book · Eva' }))
})

it('distinguishes a linked participant from the same written name alone', () => {
  const row = (personId: string | null) => ({ facts: JSON.stringify([{ kind: 'Record', people: [{ role: 'Witness', name: 'Eva', personId }] }]) })
  expect(changeDetails([{ table: 'persons', id: 'p', before: row('a'), after: row(null) }], names))
    .toEqual([{ label: 'Факты', before: 'Record (Witness: Eva [карточка: Анна])', after: 'Record (Witness: Eva)' }])
})

it('names the archive and the reliability of a source', () => {
  const row = (repositoryId: string, reliability: string) => ({ sources: JSON.stringify([{ title: 'Book', repositoryId, reliability }]) })
  const details = (after: ReturnType<typeof row>) => changeDetails([{ table: 'persons', id: 'p', before: row('a', 'copy'), after }], names, undefined, undefined, undefined, id => id === 'a' ? 'East' : 'West')
  const before = 'Book · копия или выписка · Архив: East'
  expect(details(row('b', 'copy'))).toEqual([{ label: 'Источники', before, after: 'Book · копия или выписка · Архив: West' }])
  expect(details(row('a', 'original'))).toEqual([{ label: 'Источники', before, after: 'Book · оригинал документа · Архив: East' }])
})

it('describes a change of union status with no change of date', () => {
  expect(changeDetails([{ table: 'unions', id: 'u', before: { endKind: 'separated' }, after: { endKind: 'divorced' } }]))
    .toEqual([{ label: 'Состояние союза', before: 'расстались', after: 'развод', prose: false }])
})
