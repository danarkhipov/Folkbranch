'use client'
// Settings → Genogram: the archive's own markers (made, changed, put in order, deleted), which catalogue markers the
// picker offers, and, for the owner, whether markers of sexuality and gender identity are offered at all. Editors
// manage markers as they manage places: they are the family's data, in history and undo. The identity switch is the
// owner's alone.
import { may } from '@/lib/access/policy'
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, Lock, Pencil, Plus, Trash2 } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { SwitchRow } from '@/components/ui/switch'
import { api, useApp, useT } from '@/lib/client'
import { catalogueCategory, editorsOnlyCategory, sensitiveCategory, sensitiveOwnKind, colorOf, MARKER_CATEGORIES, OWN_CATEGORY, OWN_COLOR, type MarkerColor, type MarkerKind } from '@/lib/genogram'
import { TIE_CATEGORIES, type TieKind } from '@/lib/genogram-ties'
import { isImageIcon } from '@/lib/marker-image'
import { cn } from '@/lib/utils'
import { CardRow, CardRowMain } from '@/components/ui/card-row'
import { useMarkerKinds, useMarkerWords } from '../use-marker-kinds'
import { MarkerBadge } from '../marker-badge'
import { MarkerKindFields } from '../marker-kind-fields'
import { TieSwatch, useTieKinds, useTieWords } from '../tie-controls'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Checkbox } from '@/components/ui/checkbox'
import { EmptyState } from '@/components/ui/empty-state'
import { qk } from '@/lib/query-keys'
import { Hint, SettingsPage } from '@/components/ui/section'

interface Draft { id: string | null; label: string; description: string; category: string; newCategory: string; color: MarkerColor; icon: string; image: string | null; sensitive: boolean; hidden: boolean }

export function GenogramSettings() {
  const { t, me, canEdit, confirm, notify } = useApp()
  const { kinds, identity, ready } = useMarkerKinds()
  const words = useMarkerWords()
  const qc = useQueryClient()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  const edit = (fn: (d: Draft) => Draft) => setDraft((d) => d && fn(d))
  const own = kinds.filter((k) => !k.builtin)
  const ownCategories = [...new Set(own.map((k) => k.category).filter((c) => !catalogueCategory(c) && c !== OWN_CATEGORY))]
  const refresh = () => qc.invalidateQueries({ queryKey: qk.markerKinds })
  const fail = (e: unknown) => notify(`${t('Could not save')}: ${(e as Error).message}`)
  const run = async (fn: () => Promise<unknown>) => { setBusy(true); try { await fn(); await refresh() } catch (e) { fail(e) } finally { setBusy(false) } }

  const save = (d: Draft) => run(async () => {
    const category = d.category === '+' ? d.newCategory.trim() || OWN_CATEGORY : d.category
    const body = { label: d.label.trim(), description: d.description.trim(), category, color: d.color, icon: d.icon, image: d.image, sensitive: d.sensitive, hidden: d.hidden }
    await api(d.id ? `marker-kinds/${encodeURIComponent(d.id)}` : 'marker-kinds', { method: d.id ? 'PUT' : 'POST', json: body })
    setDraft(null)
  })
  const move = (k: MarkerKind, by: -1 | 1) => {
    const ids = own.map((x) => x.id)
    const i = ids.indexOf(k.id), j = i + by
    if (j < 0 || j >= ids.length) return
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
    void run(() => api('marker-kinds/order', { json: { ids } }))
  }
  const remove = async (k: MarkerKind) => {
    const { cards } = await api<{ cards: number }>(`marker-kinds/${encodeURIComponent(k.id)}/uses`)
    const note = cards ? t('Cards that have it: {n}. It will be taken off them too; one undo in History brings it all back.').replace('{n}', String(cards)) : t('No card has it yet.')
    if (await confirm(t('Delete the marker «{name}»?').replace('{name}', () => k.label), t('Delete'), note)) void run(() => api(`marker-kinds/${encodeURIComponent(k.id)}`, { method: 'DELETE' }))
  }
  const { kinds: tieKinds } = useTieKinds()
  const tieWords = useTieWords()
  const toggleTie = (k: TieKind, shown: boolean) => run(async () => { await api(`tie-kinds/${encodeURIComponent(k.id)}`, { method: 'PUT', json: { hidden: !shown } }); await qc.invalidateQueries({ queryKey: qk.tieKinds }) })
  const toggleBuiltin = (k: MarkerKind, shown: boolean) => run(() => api(`marker-kinds/${encodeURIComponent(k.id)}`, { method: 'PUT', json: { hidden: !shown } }))
  const setIdentity = (on: boolean) => run(async () => { await api('genogram', { method: 'PUT', json: { identity: on } }); await qc.invalidateQueries({ queryKey: qk.genogram }) })

  if (!ready) return null
  return (
    <SettingsPage>
      <section className="flex flex-col gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-serif text-base font-medium">{t('Your own markers')}</h3>
          {canEdit && !draft && <Button type="button" variant="secondary" onClick={() => setDraft({ id: null, label: '', description: '', category: OWN_CATEGORY, newCategory: '', color: OWN_COLOR, icon: 'tag', image: null, sensitive: true, hidden: false })}><Plus size={14} /> {t('New marker')}</Button>}
        </div>
        <p className="text-xs text-ink-soft">{t('For what the catalogue does not have. A new marker is seen only by editors until you say otherwise.')}</p>
        {draft && !draft.id && <KindForm draft={draft} ownCategories={ownCategories} busy={busy} onChange={edit} onSave={save} onCancel={() => setDraft(null)} />}
        {!own.length && !draft && <EmptyState className="rounded-lg bg-muted px-3 py-2" title={t('No markers of your own yet.')} />}
        <ul className="flex flex-col gap-0.5">
          {own.map((k, i) => (
            <li key={k.id}>
              {draft?.id === k.id ? <KindForm draft={draft} ownCategories={ownCategories} busy={busy} onChange={edit} onSave={save} onCancel={() => setDraft(null)} /> : (
                <CardRow as="div" actionsAlways wrap actions={canEdit && <>
                      <Button type="button" variant="bar" icon disabled={busy || i === 0} aria-label={`${t('Move up')}: ${k.label}`} title={t('Move up')} onClick={() => move(k, -1)}><ArrowUp size={14} /></Button>
                      <Button type="button" variant="bar" icon disabled={busy || i === own.length - 1} aria-label={`${t('Move down')}: ${k.label}`} title={t('Move down')} onClick={() => move(k, 1)}><ArrowDown size={14} /></Button>
                      <Button type="button" variant="bar" icon aria-label={`${t('Edit')}: ${k.label}`} title={t('Edit')} onClick={() => setDraft({ id: k.id, label: k.label, description: k.description, category: k.category, newCategory: '', color: k.color, icon: k.iconName, image: isImageIcon(k.icon) ? k.icon : null, sensitive: k.sensitive, hidden: k.hidden })}><Pencil size={14} /></Button>
                      <Button type="button" variant="bar" icon tone="danger" aria-label={`${t('Delete')}: ${k.label}`} title={t('Delete')} onClick={() => void remove(k)}><Trash2 size={14} /></Button>
                </>}>
                  <CardRowMain as="div" lines="all" lead={<MarkerBadge kind={k} size={28} />} title={<span className="inline-flex items-center gap-1.5"><span className="break-anywhere">{k.label}</span>{k.sensitive && <Lock size={12} className="flex-none text-ink-soft" aria-label={t('Seen only by editors')} />}{k.hidden && <span className="rounded bg-muted px-1 text-xs text-ink-soft">{t('not offered')}</span>}</span>} meta={<span className="crow-meta">{words.category(k.category)}{k.description && ` · ${k.description}`}</span>} />
                </CardRow>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="font-serif text-base font-medium">{t('Markers from the catalogue')}</h3>
        <p className="text-xs text-ink-soft">{t('Turn off what your family will not use: it leaves the list of markers to choose from. Cards that already have it keep it.')}</p>
        {MARKER_CATEGORIES.map((c) => {
          const list = kinds.filter((k) => k.builtin && k.category === c.id)
          const shown = list.filter((k) => !k.hidden).length
          return (
            <details key={c.id} className="rounded-lg border border-border px-3 py-1.5">
              <summary className="flex min-h-9 cursor-pointer items-center gap-2">
                <span className="size-3 flex-none rounded-full border" style={{ background: colorOf(c.color).bg, borderColor: colorOf(c.color).fg }} aria-hidden />
                <span className="min-w-0 flex-1">{t(c.label)}</span>
                <span className="text-xs text-ink-soft">{shown}/{list.length}</span>
              </summary>
              <p className="mb-1 text-xs text-ink-soft">{t(c.description)}</p>
              <ul className="flex flex-col">
                {list.map((k) => (
                  <li key={k.id}>
                    <CardRow as="div" density="sm" disabled={!canEdit} className={cn(k.optIn && !identity && 'opacity-60')}>
                    <CardRowMain as="label" align="start" lines="all" lead={<><Checkbox className="mt-1.5" disabled={!canEdit || busy} checked={!k.hidden} onChange={(e) => void toggleBuiltin(k, e.target.checked)} aria-label={`${t('Offer in the list')}: ${words.label(k)}`} /><MarkerBadge kind={k} size={26} /></>}
                      title={<>{words.label(k)}{(k.sensitive || k.sensitiveWhileLiving) && <Lock size={12} className="flex-none text-ink-soft" aria-label={k.sensitive ? t('Seen only by editors') : t('Seen only by editors while the person is alive')} />}</>}
                      meta={<><Hint>{words.description(k)}</Hint>{k.sensitiveWhileLiving && <span className="block text-xs text-ink-faint">{t('Readers see it once the person has died.')}</span>}</>} />
                  </CardRow>
                  </li>
                ))}
              </ul>
            </details>
          )
        })}
      </section>

      {canEdit && (
        <section className="flex flex-col gap-2">
          <h3 className="font-serif text-base font-medium">{t('Relationship lines')}</h3>
          <p className="text-xs text-ink-soft">{t('Turn off the kinds your family will not use: they leave the list when adding a relationship. Lines already drawn keep their kind.')}</p>
          {TIE_CATEGORIES.map((c) => {
            const list = tieKinds.filter((k) => k.builtin && k.category === c.id)
            const shown = list.filter((k) => !k.hidden).length
            return (
              <details key={c.id} className="rounded-lg border border-border px-3 py-1.5">
                <summary className="flex min-h-9 cursor-pointer items-center gap-2">
                  <span className="size-3 flex-none rounded-full border" style={{ background: colorOf(c.color).bg, borderColor: colorOf(c.color).fg }} aria-hidden />
                  <span className="min-w-0 flex-1">{tieWords.category(c.id)}</span>
                  <span className="text-xs text-ink-soft">{shown}/{list.length}</span>
                </summary>
                <ul className="flex flex-col">
                  {list.map((k) => (
                    <li key={k.id}>
                      <CardRow as="div" density="sm">
                        <CardRowMain as="label" align="start" lines="all" lead={<><Checkbox className="mt-1.5" disabled={busy} checked={!k.hidden} onChange={(e) => void toggleTie(k, e.target.checked)} aria-label={`${t('Offer in the list')}: ${tieWords.label(k)}`} /><TieSwatch kind={k} className="mt-2" /></>}
                          title={<><span className="break-anywhere">{tieWords.label(k)}</span>{(k.sensitive || k.sensitiveWhileLiving) && <Lock size={12} className="flex-none text-ink-soft" aria-label={k.sensitive ? t('Hidden from readers by default') : t('Seen only by editors while the person is alive')} />}</>}
                          meta={<Hint>{tieWords.description(k)}</Hint>} />
                      </CardRow>
                    </li>
                  ))}
                </ul>
              </details>
            )
          })}
        </section>
      )}

      {may(me, 'visibility.edit') && (
        <section className="flex flex-col gap-2">
          <h3 className="font-serif text-base font-medium">{t('Sexuality and gender identity')}</h3>
          <SwitchRow title={t('Offer the sexuality and gender markers')} description={t('Off by default. In some countries such data about a living person can put them at risk, even inside a family. Mark a living person only with their consent. These markers are never shown to readers or view links.')} checked={identity} disabled={busy} onChange={(on) => void setIdentity(on)} />
        </section>
      )}
    </SettingsPage>
  )
}

/** A marker of the archive's own: its name, what it means, its category, colour and icon, and who sees it. */
function KindForm({ draft, ownCategories, busy, onChange, onSave, onCancel }: { draft: Draft; ownCategories: string[]; busy: boolean; onChange: (fn: (d: Draft) => Draft) => void; onSave: (d: Draft) => void; onCancel: () => void }) {
  const t = useT()
  const set = (patch: Partial<Draft>) => onChange((d) => ({ ...d, ...patch }))
  const editorsOnly = editorsOnlyCategory(draft.category)
  const closed = sensitiveCategory(draft.category)
  const preview: MarkerKind = { id: 'preview', builtin: false, label: draft.label, description: draft.description, category: draft.category, color: draft.color, icon: draft.image ?? draft.icon, iconName: draft.icon, glyph: '•', sensitive: draft.sensitive, sensitiveWhileLiving: false, optIn: false, editorsOnly, hidden: draft.hidden, position: 0 }
  const pickCategory = (category: string) => {
    const c = catalogueCategory(category)
    set({ category, ...(c ? { color: c.color } : {}) })
  }
  return (
    <form className="flex flex-col gap-2.5 rounded-lg border border-border bg-paper/60 p-3" onSubmit={(e) => { e.preventDefault(); if (draft.label.trim()) onSave(draft) }}>
      <div className="flex items-center gap-2.5">
        <MarkerBadge kind={preview} size={34} />
        <Input value={draft.label} maxLength={40} onChange={(e) => set({ label: e.target.value })} placeholder={t('Name, up to 40 characters')} aria-label={t('Name of the marker')} autoFocus />
      </div>
      <Input value={draft.description} maxLength={140} onChange={(e) => set({ description: e.target.value })} placeholder={t('What it means, in one line (optional)')} aria-label={t('What it means')} />
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label={t('Category')}>
          <Select aria-label={t('Category')} value={draft.category} onChange={pickCategory} options={[
            ...MARKER_CATEGORIES.map((c) => ({ value: c.id, label: t(c.label) })),
            { value: OWN_CATEGORY, label: t('Own markers') },
            ...ownCategories.map((c) => ({ value: c, label: c })),
            { value: '+', label: t('New category…') },
          ]} />
        </Field>
        {draft.category === '+' && (
          <Field label={t('Name of the new category')}>
            <Input value={draft.newCategory} maxLength={40} onChange={(e) => set({ newCategory: e.target.value })} />
          </Field>
        )}
      </div>
      <MarkerKindFields value={draft} onChange={set} />
      <SwitchRow title={t('Seen only by editors')} description={editorsOnly ? t('This kind is never shown to readers or view links.') : closed ? t('Markers in this category are hidden from readers unless an editor opens one on a card.') : t('Readers and view links do not see it on any card.')} disabled={closed} checked={sensitiveOwnKind(draft)} onChange={(sensitive) => set({ sensitive })} />
      <SwitchRow title={t('Offer in the list')} description={t('Off: it is not offered when adding markers; cards that have it keep it.')} checked={!draft.hidden} onChange={(on) => set({ hidden: !on })} />
      <div data-marker-actions className="sticky bottom-0 z-10 -mx-3 -mb-3 flex gap-2 rounded-b-lg border-t border-border bg-paper px-3 py-2">
        <Button type="submit" variant="secondary" className="font-medium" disabled={busy || !draft.label.trim() || (draft.category === '+' && !draft.newCategory.trim())}>{t('Save')}</Button>
        <Button type="button" data-settings-cancel variant="secondary" onClick={onCancel}>{t('Cancel')}</Button>
      </div>
    </form>
  )
}
