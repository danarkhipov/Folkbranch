'use client'
// The settings of a card: who may see it, and its groups. Split from person-details.tsx.
import { useApp } from '@/lib/client'
import { shownTags, type Person } from '@/lib/types'
import { ActionIcon } from './ui/action-button'
import { SwitchRow } from '@/components/ui/switch'
import { Tags } from 'lucide-react'
import { CloseButton } from '@/components/ui/icon-button'
import { TagInput } from './person-fields'
import type { CardWriter } from './use-card-writer'

export function CardSettings({ person, card }: { person: Person; card: CardWriter }) {
  const { t, canEdit } = useApp()
  const ro = !canEdit
  const { patch, edit } = card
  if (ro && !person.keepPrivate && !shownTags(person.tags).length) return null
  return (
    <section className="border-t border-border pt-3">
      <h4 className="flex items-center gap-2 text-base font-medium"><ActionIcon action="settings" size={16} />{t('Card settings')}</h4>
      <div className="mt-3 flex flex-col gap-3">
        {/* Offered for the living too: turned on first, it keeps the card hidden when the person is marked as deceased. */}
        {!ro && <SwitchRow title={t('Only editors can see this person')} description={t('People who can only view, and people with a view link, will not see this card, its pages or its stories. Living people are hidden from them in the same way.')} checked={!!person.keepPrivate} onChange={(on) => patch({ keepPrivate: on })} />}

        {ro && person.keepPrivate && <p className="text-xs text-ink-soft">{t('Only editors can see this person')}</p>}

        {(shownTags(person.tags).length > 0 || !ro) && (
          <section className="flex flex-col gap-2">
            <h5 className="flex items-center gap-2 font-medium"><Tags size={15} aria-hidden />{t('Groups')}</h5>
            {!ro && <p className="text-xs text-ink-soft">{t('For example, the father\'s side. Shows people together.')}</p>}
            <div className="flex flex-wrap gap-1.5 items-center">
              {shownTags(person.tags).map((tag) => (
                <span key={tag} className="flex items-center gap-1.5 rounded-md bg-muted ps-2.5 pe-1.5 min-h-8 text-xs break-anywhere min-w-0">
                  {tag}
                  {!ro && <CloseButton size="inline" action="remove" label={`${t('Remove')}: ${tag}`} className="size-6 text-ink-faint hover:text-destructive" onClick={() => edit('tags', (list) => list.filter((x) => x !== tag))} />}
                </span>
              ))}
              {!ro && <TagInput existing={person.tags} onAdd={(tag) => edit('tags', (list) => [...list, tag])} />}
            </div>
          </section>
        )}

      </div>
    </section>
  )
}
