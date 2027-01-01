'use client'
// The basics of a card: sex, birth and death with their places, and other names. Split from person-details.tsx.
import { Baby, Cross, MapPin, TriangleAlert, UserRound, ALargeSmall, type LucideIcon } from 'lucide-react'
import { useApp, useDates } from '@/lib/client'
import { summary } from '@/lib/claims'
import { isLiving, PRESUMED_DEAD_AGE } from '@/lib/life'
import { ageAt } from '@/lib/family-dates'
import { ageWords } from '@/lib/names'
import type { ClaimField, Person } from '@/lib/types'
import { DateHint, PlaceHint } from './person-extras'
import { Field, DateField, Segmented } from './person-fields'
import { Select } from '@/components/ui/select'
import { Button } from '@/components/ui/button'
import { Notice } from '@/components/ui/notice'
import type { CardWriter } from './use-card-writer'

function Caption({ icon: Icon, children }: { icon: LucideIcon; children: string }) {
  return <span className="grid grid-cols-[15px_minmax(0,1fr)] items-start gap-2 text-ink-soft @max-[390px]:not-first:mt-2">
    <Icon size={15} className="mt-0.5" aria-hidden />{children}
  </span>
}

export function Basics({ person, card, version, places }: {
  person: Person; card: CardWriter; version: (field: ClaimField) => React.ReactNode; places: string[]
}) {
  const { t, canEdit, lang, notify } = useApp()
  const dates = useDates()
  const { saveClaimField, patch, markDeceased, saveDeath, save } = card
  const ro = !canEdit
  const alive = isLiving(person)
  const today = new Date()
  const now = today.getFullYear()
  const age = person.birthYear ? (alive ? now : person.deathYear) : null
  const years = person.birthYear && age ? ageAt(person.birthDate, alive ? today : person.deathDate, age - person.birthYear) : null
  const badOrder = !!(person.birthYear && person.deathYear && person.deathYear < person.birthYear)
  const tooOld = alive && !!person.birthYear && now - person.birthYear > PRESUMED_DEAD_AGE
  const f = person.sex === 'F', u = person.sex === 'U'
  const known = summary(person)
  const vital = (birth: boolean) => {
    const date = birth ? 'birthDate' : 'deathDate'
    const place = birth ? 'birthPlace' : 'deathPlace'
    const placeId = birth ? 'birthPlaceId' : 'deathPlaceId'
    const caption = <Caption icon={birth ? Baby : Cross}>{birth ? t('Birth') : alive ? t('Status') : t('Death')}</Caption>
    if (ro) {
      const status = !birth && alive ? (u ? t('Living_either') : f ? t('Living_female') : t('Living_male')) : ''
      const text = [status, dates.date(person[date]) || person[date], person[place], !birth && years !== null && years >= 0 && ageWords(years, lang)].filter(Boolean).join(' · ')
      return <>
        {caption}
        <div className="min-w-0" data-vital={date}>
          {text || '—'}
          {person.claims.some(c => c.field === date) && version(date)}
          {person.claims.some(c => c.field === place) && version(place)}
        </div>
      </>
    }
    const prefix = birth ? 'f-birth' : 'f-death'
    return <>
      {caption}
      <div className="min-w-0 flex flex-col gap-1">
        {!birth && <div className="flex flex-wrap items-center gap-x-2">
          <Segmented label={t('Status')} value={alive ? 'alive' : 'dead'} onChange={async (v) => {
            // A written death wins, so the switch says why it stays.
            if (v === 'alive') return person.deathDate ? void notify(t('This card has a date of death, so it counts as deceased. Remove the date first.')) : patch({ living: true })
            if (await markDeceased()) setTimeout(() => document.getElementById('f-death-date')?.focus(), 80) }} options={[['alive', t(u ? 'Living_either' : f ? 'Living_female' : 'Living_male')], ['dead', t(u ? 'Deceased_either' : f ? 'Deceased_female' : 'Deceased')]]} />
          {years !== null && years >= 0 && <span className="text-ink-soft" title={alive ? t('age') : t('lived')}>{ageWords(years, lang)}</span>}
        </div>}
        {(birth || !alive || person[date] || person[place]) && <>
          {/* The field's box reaches 7 px past its words (.grow-text): what stands beside it starts after that. */}
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1"><DateField accuracyAfter label={birth ? t('Date of birth_label') : t('Date of death_label')} id={prefix + '-date'} readOnly={ro} value={person[date]} placeholder={t(birth ? 'e.g. 1890_comma' : 'e.g. 1950_comma')} onSave={birth ? saveClaimField(date) : saveDeath} /></div>
            {version(date)}
          </div>
          <DateHint date={person[date]} field={birth ? 'birth' : 'death'} person={person} onFix={birth ? saveClaimField(date) : saveDeath} />
          <div className="flex items-center gap-2">
            <MapPin size={15} className="shrink-0 text-ink-soft" aria-hidden />
            <Field label={birth ? t('Birthplace') : t('Place of death')} id={prefix + '-place'} suggestions={places} readOnly={ro} value={person[place]} placeholder={t('e.g. Paris')} onSave={saveClaimField(place)} />
            {version(place)}
          </div>
          <PlaceHint text={person[place]} placeId={person[placeId]} onPick={(id) => patch({ [placeId]: id })} />
        </>}
      </div>
    </>
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <h4 className="text-base font-medium">{t('Basics')}</h4>
      {(known.documented + known.told + known.conflict > 0) && (
        <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
          {known.conflict > 0 && <span className="text-destructive"><TriangleAlert size={12} className="me-1 inline -mt-0.5" aria-hidden /> {t('conflicts')}: {known.conflict}</span>}
          {known.documented > 0 && <span className="text-ink-soft">{t('documented')}: {known.documented}</span>}
          {known.told > 0 && <span className="text-ink-soft">{t('by word of mouth')}: {known.told}</span>}
        </p>
      )}

      <div className="grid grid-cols-1 items-baseline gap-x-3 gap-y-1 @min-[390px]:grid-cols-[8rem_minmax(0,1fr)] @min-[390px]:gap-y-3">
        <Caption icon={UserRound}>{t('Sex')}</Caption>
        <div id="f-sex">
          {ro ? (u ? t('Unknown') : f ? t('Female') : t('Male')) : (
            <Select size="quiet" aria-label={t('Sex')} value={person.sex} onChange={(sex) => patch({ sex: sex as Person['sex'] })}
              options={[{ value: 'M', label: t('Male') }, { value: 'F', label: t('Female') }, { value: 'U', label: t('Unknown') }]} />
          )}
        </div>
        {vital(true)}
        {vital(false)}
        {(person.maidenName || (f && !ro)) && <>
          <Caption icon={ALargeSmall}>{t('Maiden name')}</Caption>
          <Field id="f-maiden" label={t('Maiden name')} readOnly={ro} value={person.maidenName} placeholder={t('maiden name')} onSave={saveClaimField('maidenName')} />
        </>}
        {(person.otherNames || !ro) && <>
          <Caption icon={ALargeSmall}>{t('Other names')}</Caption>
          <Field label={t('Other names')} readOnly={ro} value={person.otherNames} placeholder={t('nickname, baptismal name')} onSave={save('otherNames')} />
        </>}
      </div>

      {badOrder && <Notice>{t('Death date is before birth date: check the years')}</Notice>}
      {tooOld && canEdit && <p className="text-xs text-ink-soft">{t('Over 110 years old.')} <Button variant="link" size="xs" onClick={() => void markDeceased()}>{t('Mark as deceased')}</Button></p>}

    </div>
  )
}
