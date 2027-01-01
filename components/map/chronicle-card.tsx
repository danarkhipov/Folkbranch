'use client'
// One chronicle entry as an article: its dates, its headline, the key to its zones, the story, the relatives it
// touched and where to read more. The front page (wide screens) and the card in the bar (phones and tablets) both
// print entries this way.
import { useState, type CSSProperties } from 'react'
import { useDates, useWords } from '@/lib/client'
import { formatSpan, pickText, textLanguage, type Entry, type Shape, type Tone } from '@/lib/chronicle'
import { shortUrl } from '@/lib/linkify'
import { ChronicleText, paragraphs } from './chronicle-text'
import { CloseButton, IconButton } from '@/components/ui/icon-button'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import type { Person } from '@/lib/types'
import { Portrait } from '../portrait'
import { Row, RowMain } from '@/components/ui/card-row'
import { useEscape } from '@/components/hooks/use-escape'
/** A relative's face in an entry: small, in the entry's sepia so a photo does not outshine the text. */
const FACE = 'block size-6 flex-none rounded-full bg-muted ring-1 ring-ink [filter:grayscale(.6)_sepia(.35)_contrast(.95)]'

/** Who sees the chronicle, for the owner: only them, or everyone who can open the archive. */
export type ChronicleShow = 'owner' | 'all'

export interface ArticleActions {
  /** The headline: the moment goes to the entry's start and the camera to its shape. */
  onHeadline?: (e: Entry) => void
  /** A relative's line or a mention: follow them, at the line's year when it has one. */
  onPerson: (id: string, year?: number) => void
  /** A relative's line hovered: their face on the map looks as if hovered too. */
  onHover?: (id: string | null) => void
  personFor: (id: string) => Person | undefined
  nameOf: (id: string) => string
  /** Story focus: the entry whose relatives alone stay in full ink, or none; pressed again, the whole family. */
  story?: string | null
  onStory?: (e: Entry | null) => void
  onEdit?: (e: Entry) => void
}

/** A zone's swatch in the key, drawn as the map draws its hatch. */
export function swatch(tone: Tone): CSSProperties {
  if (tone === 1) return { background: 'repeating-linear-gradient(45deg, color-mix(in srgb, var(--ink) 22%, transparent) 0 1px, transparent 1px 4.24px), color-mix(in srgb, var(--ink) 5%, transparent)', boxShadow: 'inset 0 0 0 1px color-mix(in srgb, var(--ink) 45%, transparent)' }
  if (tone === 2) return { background: 'repeating-linear-gradient(-45deg, color-mix(in srgb, var(--accent) 30%, transparent) 0 1px, transparent 1px 4.24px), color-mix(in srgb, var(--accent) 7%, transparent)', boxShadow: 'inset 0 0 0 1px color-mix(in srgb, var(--accent) 60%, transparent)' }
  return { background: 'radial-gradient(circle, color-mix(in srgb, var(--ink-soft) 35%, transparent) 0.6px, transparent 0.9px) 0 0 / 6px 6px', outline: '1px dashed color-mix(in srgb, var(--ink-soft) 50%, transparent)', outlineOffset: '-1px' }
}

/** `short`: the first paragraph and "Keep reading", for an article below the first. */
export function ChronicleArticle({ entry, shape, short = false, actions }: { entry: Entry; shape?: Shape; short?: boolean; actions: ArticleActions }) {
  const { t, lang, archiveLang, dates } = useWords()
  const d = useDates()
  const [more, setMore] = useState(false)
  const pick = (x: Entry['title']) => pickText(x, lang, archiveLang)
  const title = pick(entry.title), body = pick(entry.body), link = pick(entry.link)
  const cut = short && !more && paragraphs(body).length > 1
  const when = d.moment(entry.updatedAt)
  return (
    <article id={`chronicle-${entry.key}`} className="chronicle-article" aria-label={title}>
      <header className="chronicle-entry-header">
        <div>
          <p className="chronicle-kicker">{formatSpan(entry.from, entry.to, lang, dates.format)}</p>
          <h3 className="chronicle-headline" lang={textLanguage(entry.title, lang, archiveLang)}>
            {actions.onHeadline ? <Button variant="bare" type="button" onClick={() => actions.onHeadline!(entry)}>{title}</Button> : title}
          </h3>
        </div>
        {actions.onEdit && (
          <IconButton action="edit" onClick={() => actions.onEdit?.(entry)} />
        )}
      </header>
      {shape?.kind === 'zones' && (
        <ul className="chronicle-legend">
          {shape.zones.map((z) => <li key={z.id}><span className="chronicle-swatch" style={swatch(z.tone)} aria-hidden />{pick(z.name)}</li>)}
        </ul>
      )}
      {body && (
        <div className="chronicle-body" lang={textLanguage(entry.body, lang, archiveLang)}>
          <ChronicleText value={body} first={cut} onPerson={(id) => actions.onPerson(id)} />
          {cut && <Button variant="link" size="xs" className="chronicle-more" onClick={() => setMore(true)}>{t('Keep reading')}</Button>}
        </div>
      )}
      {entry.people.length > 0 && (
        <section className="chronicle-family" aria-label={t('In the family')}>
          <p className="chronicle-kicker">{t('In the family')}</p>
          {entry.people.map((l, i) => {
            const year = l.year === undefined ? undefined : Math.floor(l.year)
            const person = actions.personFor(l.personId)
            return (
              <Row as="div" density="sm" key={`${l.personId}-${l.at ?? ''}-${i}`} data-chronicle-line=""
                onPointerEnter={() => actions.onHover?.(l.personId)} onPointerLeave={() => actions.onHover?.(null)} onFocus={() => actions.onHover?.(l.personId)} onBlur={() => actions.onHover?.(null)}>
                <RowMain align="start" lines={1} onClick={() => actions.onPerson(l.personId, l.year)}
                  lead={person ? <Portrait person={person} className={FACE} /> : <span className={FACE} aria-hidden />}
                  title={actions.nameOf(l.personId)}
                  trail={year !== undefined && <span className="flex-none text-xs tabular-nums text-ink-faint">{year}</span>}
                  meta={<span className="block font-serif text-sm leading-5 text-ink-soft" lang={textLanguage(l.text, lang, archiveLang)}>{pick(l.text)}</span>} />
              </Row>
            )
          })}
        </section>
      )}
      {link && <a className="chronicle-link" href={link} target="_blank" rel="noreferrer noopener">{t('More at {host}').replace('{host}', () => shortUrl(link))}</a>}
      {actions.onStory && entry.people.length > 0 && (
        <Button type="button" variant="bar" className="mt-4 h-auto min-h-(--h-md) w-full whitespace-normal border border-border py-1.5 aria-pressed:border-ink aria-pressed:text-ink" aria-pressed={actions.story === entry.key} onClick={() => actions.onStory!(actions.story === entry.key ? null : entry)}>
          {actions.story === entry.key ? t('The whole family_nominative') : t('Show only those it touched')}
        </Button>
      )}
      {entry.by && <p className="chronicle-print">{t('Entry by {by}, {date}').replace('{by}', () => entry.by).replace('{date}', () => when)}</p>}
    </article>
  )
}

/**
 * The card in the bar, on phones and tablets: the entry the chip names, a row of the others going on to switch to,
 * and a close button. Escape closes it.
 */
export function ChronicleCard({ entries, shown, shapes, onShow, onClose, actions }: { entries: Entry[]; shown: Entry; shapes: Map<string, Shape>; onShow: (key: string) => void; onClose: () => void; actions: ArticleActions }) {
  const { t, lang, archiveLang } = useWords()
  useEscape((e) => { e.preventDefault(); onClose() }, { ignoreHandled: true })
  const others = entries.filter((e) => e.key !== shown.key)
  return (
    <div className="chronicle-card" role="region" aria-label={t('Chronicle')}>
      <CloseButton className="absolute right-0 top-0.5" onClick={onClose} />
      {others.length > 0 && (
        <div className="mb-2.5 mr-11 flex flex-wrap gap-1.5">
          {others.map((e) => <Chip key={e.key} size="sm" onClick={() => onShow(e.key)}><span className="truncate">{pickText(e.title, lang, archiveLang)}</span></Chip>)}
        </div>
      )}
      <ChronicleArticle key={shown.key} entry={shown} shape={shapes.get(shown.key)} actions={actions} />
    </div>
  )
}
