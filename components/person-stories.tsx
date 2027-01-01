'use client'
import { may } from '@/lib/access/policy'
import { useEffect, useRef, useState } from 'react'
import { lazyPart } from './lazy'
import { FRAMES } from './window-frames'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { EyeOff, Link2, Mic, ScrollText } from 'lucide-react'
import { api, useApp, useDates } from '@/lib/client'
import { activeApiTransport } from '@/lib/api-transport'
import { personName, type Person, type Story } from '@/lib/types'
import { ReadText } from './person-fields'
import { AskDialog, PersonRequests } from './story-ask'
import { Button } from '@/components/ui/button'
import { PagedList } from '@/components/ui/paged-list'
import { EmptyState } from '@/components/ui/empty-state'
import { ActionButton } from '@/components/ui/action-button'
import { qk } from '@/lib/query-keys'
import { NoAnswer, unanswered } from '@/components/ui/no-answer'

const StoryDialog = lazyPart(() => import('./story-dialog').then((m) => m.StoryDialog), { rank: 16, name: 'story', frame: FRAMES.story })
const StoryFactDialog = lazyPart(() => import('./story-dialog').then((m) => m.StoryFactDialog), { rank: 16, name: 'story', frame: FRAMES.storyFact })

/** A recording from a browser may not say how long it is until read to the end, and without that the player cannot jump. */
function Voice({ id }: { id: string }) {
  const ref = useRef<HTMLAudioElement>(null)
  useEffect(() => {
    const a = ref.current
    if (!a) return
    const measure = () => {
      if (a.duration !== Infinity) return
      const back = () => { if (a.duration === Infinity) return; a.removeEventListener('durationchange', back); a.currentTime = 0 }
      a.addEventListener('durationchange', back)
      a.currentTime = 1e7
    }
    a.addEventListener('loadedmetadata', measure)
    return () => a.removeEventListener('loadedmetadata', measure)
  }, [])
  return <audio ref={ref} controls preload="metadata" className="mt-1.5 h-9 w-full" src={`/api/v1/stories/${id}/audio`} />
}

export function StoriesTab({ person }: { person: Person }) {
  const { t, canEdit, me, byId, confirm, notify } = useApp()
  const fmt = useDates()
  const demo = !!activeApiTransport()
  const qc = useQueryClient()
  const key = qk.storiesOf(person.id)
  const asked = useQuery({ queryKey: key, queryFn: () => api<Story[]>(`persons/${person.id}/stories`) })
  const stories = asked.data ?? []
  const [editing, setEditing] = useState<Story | 'new' | null>(null)
  const [asking, setAsking] = useState(false)
  const [fact, setFact] = useState<Story | null>(null)
  const teller = (s: Story) => {
    const p = s.tellerId ? byId.get(s.tellerId) : null
    return (p && personName(p)) || s.tellerName
  }
  const remove = async (s: Story) => {
    if (!(await confirm(s.title ? t('Delete the story «{name}»?').replace('{name}', () => s.title) : t('Delete the story?'), t('Delete'), t('You can bring it back in History.')))) return
    await api(`stories/${s.id}`, { method: 'DELETE' }).catch((e) => notify(String(e.message)))
    qc.invalidateQueries({ queryKey: qk.stories })
    qc.invalidateQueries({ queryKey: qk.history })
  }
  // Only who may see it changes; everything else is sent as it was read.
  const setPrivate = async (s: Story, keepPrivate: boolean) => {
    await api(`stories/${s.id}`, { method: 'PATCH', json: { title: s.title, body: s.body, tellerId: s.tellerId, tellerName: s.tellerName, toldOn: s.toldOn, about: s.about, durationSec: s.durationSec, keepPrivate, baseUpdatedAt: s.updatedAt } }).catch((e) => notify(String(e.message)))
    qc.invalidateQueries({ queryKey: qk.stories })
    qc.invalidateQueries({ queryKey: qk.history })
  }
  return (
    <div className="px-4 py-4 flex flex-col gap-3">
      {may(me, 'story.tell') && (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" aria-haspopup="dialog" aria-expanded={editing === 'new'} data-warm="story" onClick={() => setEditing('new')}>{demo ? <ScrollText size={14} /> : <Mic size={14} />} {t('Add a story')}</Button>
          {canEdit && !demo && <Button variant="ghost" aria-haspopup="dialog" aria-expanded={asking} onClick={() => setAsking(true)}><Link2 size={14} /> {t('Ask to tell by a link')}</Button>}
        </div>
      )}
      {canEdit && !demo && <PersonRequests person={person} />}
      {!stories.length && <p className="text-xs text-ink-soft">{t('Stories are kept apart from the record: they are someone\'s words, not checked facts.')}</p>}
      {unanswered(asked) ? <NoAnswer query={asked} /> : !stories.length && <EmptyState title={t('No stories yet')} />}
      <PagedList items={stories} className="grid gap-3" label={t('Stories')} text={s => [s.title, s.body, s.toldOn, teller(s)].join(' ')}>{s => {
        const who = teller(s)
        const line = [who && `${t('As told by')}: ${who}`, fmt.date(s.toldOn), s.createdBy && `${t('Added by')}: ${s.createdBy}`].filter(Boolean).join(' · ')
        return (
          <article key={s.id} className="min-w-0 border-t border-border pt-3 pb-1">
            {s.title && <h4 className="font-serif text-base font-medium leading-snug break-anywhere">{s.title}</h4>}
            {line && <p className="text-xs text-ink-soft break-anywhere">{line}</p>}
            {s.keepPrivate && <p className="flex items-center gap-1 text-xs text-ink-soft"><EyeOff size={12} /> {t('Editors only')}</p>}
            {!demo && s.hasAudio && <Voice id={s.id} />}
            {demo && s.hasAudio && <p className="mt-1.5 text-xs text-ink-faint">{t('Audio playback is unavailable in the browser demo.')}</p>}
            {s.body && <p className="mt-1.5 break-anywhere text-sm leading-relaxed"><ReadText value={s.body} /></p>}
            {canEdit && (
              <div className="-mx-2 mt-1 flex flex-wrap gap-0.5 text-ink-soft">
                <Button variant="ghost" size="xs" className="text-ink-soft" leading={ScrollText} onClick={() => setFact(s)}>{t('Make it a fact')}</Button>
                <ActionButton action={s.keepPrivate ? 'show' : 'hide'} variant="ghost" size="xs" className="text-ink-soft" onClick={() => setPrivate(s, !s.keepPrivate)}>{t(s.keepPrivate ? 'Show to readers' : 'Hide from readers')}</ActionButton>
                <ActionButton action="edit" variant="ghost" size="xs" className="text-ink-soft" aria-label={t('Edit the story')} onClick={() => setEditing(s)}>{t('Edit')}</ActionButton>
                <ActionButton action="delete" variant="ghost" size="xs" className="ml-auto text-ink-soft hover:text-destructive" aria-label={t('Delete the story')} onClick={() => remove(s)}>{t('Delete')}</ActionButton>
              </div>
            )}
          </article>
        )
      }}</PagedList>
      {editing && <StoryDialog person={person} story={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onAsk={canEdit && !demo && editing === 'new' ? () => { setEditing(null); setAsking(true) } : undefined} />}
      {asking && !demo && <AskDialog person={person} onClose={() => setAsking(false)} />}
      {fact && <StoryFactDialog story={fact} teller={teller(fact)} person={person} onClose={() => setFact(null)} />}
    </div>
  )
}
