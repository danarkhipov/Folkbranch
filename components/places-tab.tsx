'use client'
import { Resettable } from '@/components/ui/resettable'
import { IconButton } from '@/components/ui/icon-button'
import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { PlaceMap, useLandAt } from './place-map'
import { ExternalLink, MapPin, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { SearchField } from '@/components/ui/search-field'
import { Select } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useFormCopy, api, useApp, useWords } from '@/lib/client'
import { coordinateIssue, findPlace, mapSpots, onMap, parseCoords, placeChain, placesInUse, PLACE_KINDS, similarPlaces } from '@/lib/places'
import { personName, type Place, type PlaceName, type Repository } from '@/lib/types'
import { Segmented } from './person-fields'
import { guessKey, PointCandidates, PointGuessList, usePointGuesses } from './point-guesses'
import { Field } from '@/components/ui/field'
import { EmptyState } from '@/components/ui/empty-state'
import { ActionButton } from '@/components/ui/action-button'
import { qk } from '@/lib/query-keys'
import { NoAnswer, unanswered } from '@/components/ui/no-answer'
import { Notice } from '@/components/ui/notice'
import { FieldGrid } from '@/components/ui/section'

export const usePlaces = () => useQuery({ queryKey: qk.places, queryFn: () => api<Place[]>('places') })
export const useRepositories = () => useQuery({ queryKey: qk.repositories, queryFn: () => api<Repository[]>('repositories') })

/** The map and its library load only when someone opens it. */

/** Coordinates also open in a map the person chooses, outside the archive. */

type Draft = Omit<Place, 'id'> & { id: string | null }

function PlaceForm({ draft, places, onDone }: { draft: Draft; places: Place[]; onDone: () => void }) {
  const { t, notify } = useWords()
  const qc = useQueryClient()
  const [d, setD] = useState(draft)
  const [lat, setLat] = useState(d.lat === null ? '' : String(d.lat))
  const [lon, setLon] = useState(d.lon === null ? '' : String(d.lon))
  const [busy, setBusy] = useState(false)
  const accepted = useFormCopy(t('Place'), [d.name, d.kind, d.parentId, lat, lon, ...d.otherNames.map(n => n.name), d.note].join('\n'))
  // Nothing inside this place can become what it belongs to.
  const inside = useMemo(() => new Set(d.id ? places.filter((p) => placeChain(p, places).some((x) => x.id === d.id)).map((p) => p.id) : []), [d.id, places])
  const num = (s: string) => (s.trim() === '' ? null : Number(s.replace(',', '.')))
  const landAt = useLandAt()
  const point = useMemo(() => coordinateIssue(num(lat), num(lon), landAt), [lat, lon, landAt])
  /**
   * A pair pasted into the latitude field is split into both: "55°45′N 37°37′E", "55.7558, 37.6173". Only a paste, or
   * a whole pair left in the field: split on every key, "55.7, 3" was taken as a point before the rest was typed.
   */
  const splitPair = (value: string) => {
    const pair = parseCoords(value)
    if (!pair) return false
    setLat(String(pair.lat))
    setLon(String(pair.lon))
    return true
  }
  const swap = () => { setLat(lon); setLon(lat) }
  const save = async () => {
    setBusy(true)
    try {
      const body = { name: d.name, kind: d.kind, parentId: d.parentId, otherNames: d.otherNames.filter((n) => n.name.trim()), lat: num(lat), lon: num(lon), note: d.note }
      await api(d.id ? `places/${d.id}` : 'places', { method: d.id ? 'PUT' : 'POST', json: body })
      accepted()
      await qc.invalidateQueries({ queryKey: qk.places })
      qc.invalidateQueries({ queryKey: qk.placeGuesses })
      onDone()
    } catch (e) {
      notify(`${t('Not saved_failed')}: ${(e as Error).message}`)
    } finally {
      setBusy(false)
    }
  }
  const setName = (i: number, patch: Partial<PlaceName>) => setD({ ...d, otherNames: d.otherNames.map((n, j) => (j === i ? { ...n, ...patch } : n)) })
  const badCoords = [lat, lon].some((s) => s.trim() && !Number.isFinite(num(s)))
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border bg-white p-3">
      <Field label={t('Title_name')}><Input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} /></Field>
      <FieldGrid by="screen">
        <Field group label={t('Kind')}><Resettable active={!!d.kind} label={t('Clear') + ' · ' + t('Kind')} onReset={() => setD({ ...d, kind: '' })}>
            <Select aria-label={t('Kind')} value={d.kind} onChange={(kind) => setD({ ...d, kind })} options={[{ value: '', label: t('Not given') }, ...PLACE_KINDS.map((k) => ({ value: k, label: t(k) }))]} />
          </Resettable></Field>
        <Field group label={t('Part of')}><Resettable active={!!d.parentId} label={t('Clear') + ' · ' + t('Part of')} onReset={() => setD({ ...d, parentId: null })}>
            <Select aria-label={t('Part of')} value={d.parentId ?? ''} onChange={(v) => setD({ ...d, parentId: v || null })} options={[{ value: '', label: t('Nothing') }, ...places.filter((p) => !inside.has(p.id) && p.id !== d.id).map((p) => ({ value: p.id, search: p.otherNames.map((n) => n.name).join(' '), label: p.kind ? `${p.name} (${t(p.kind).toLowerCase()})` : p.name }))]} />
          </Resettable></Field>
      </FieldGrid>
      <div className="flex flex-col gap-1 text-xs text-ink-soft">
        {t('Other and older names')}
        {d.otherNames.map((n, i) => (
          <div key={i} className="flex gap-1.5">
            <Input aria-label={t('Title_name')} value={n.name} placeholder={t('For example, Kalinin')} onChange={(e) => setName(i, { name: e.target.value })} />
            <Input aria-label={t('Years')} className="w-32 flex-none" value={n.years} placeholder={t('1931–1990')} onChange={(e) => setName(i, { years: e.target.value })} />
            <IconButton action="remove" tone="danger" className="flex-none" onClick={() => setD({ ...d, otherNames: d.otherNames.filter((_, j) => j !== i) })} />
          </div>
        ))}
        <Button type="button" variant="link" className="self-start" onClick={() => setD({ ...d, otherNames: [...d.otherNames, { name: '', years: '' }] })}>+ {t('name')}</Button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('Latitude')}><Input inputMode="decimal" value={lat} placeholder="56.86" onChange={(e) => setLat(e.target.value)} onPaste={(e) => { if (splitPair(e.clipboardData.getData('text'))) e.preventDefault() }} onBlur={(e) => splitPair(e.target.value)} /></Field>
        <Field label={t('Longitude')}><Input inputMode="decimal" value={lon} placeholder="35.90" onChange={(e) => setLon(e.target.value)} /></Field>
      </div>
      {badCoords && <Notice>{t('Coordinates are numbers, such as 56.86')}</Notice>}
      {point && (
        <p role={point.block ? 'alert' : 'status'} className={`text-xs ${point.block ? 'text-destructive' : 'text-rust'}`}>
          {point.kind === 'range' && t('Latitude runs from −90 to 90 and longitude from −180 to 180. Check the coordinates')}
          {point.kind === 'zero' && t('0, 0 is an empty point in the ocean, not a place. Check the coordinates')}
          {point.kind === 'sea' && t('The point is at sea — check the coordinates')}
          {point.kind === 'swapped' && <>
            {t('Latitude and longitude look swapped')}{' '}
            <Button type="button" variant="link" onClick={swap}>{t('Swap')}</Button>
          </>}
        </p>
      )}
      <Field label={t('Note')}><Textarea rows={2} value={d.note} onChange={(e) => setD({ ...d, note: e.target.value })} /></Field>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={busy || !d.name.trim() || badCoords || !!point?.block} onClick={save}>{t('Save')}</Button>
        <Button size="sm" variant="secondary" onClick={onDone}>{t('Cancel')}</Button>
      </div>
    </div>
  )
}

/** Every place the archive mentions, as written, and what is known of each: what it belonged to and its other names. */
export function PlacesTab({ onOpen }: { onOpen: (id: string) => void }) {
  const { t, view: graph, byId, canEdit, confirm } = useApp()
  const qc = useQueryClient()
  const { data: places = [] } = usePlaces()
  const [editing, setEditing] = useState<Draft | null>(null)
  // Which row the form opened under: a place, or a place as written that has no record yet.
  const [at, setAt] = useState('')
  const [mapId, setMapId] = useState<string | null>(null)
  const [filter, setFilter] = useState('')
  const [view, setView] = useState<'list' | 'map'>('list')
  const uses = useMemo(() => placesInUse(graph), [graph])
  const marks = useMemo(() => mapSpots(graph, places).map((s) => ({
    id: s.place.id, lat: s.place.lat, lon: s.place.lon, title: s.place.name,
    note: [placeChain(s.place, places).slice(1).map((x) => x.name).join(' → '), s.place.otherNames.map((n) => n.name).join(', ')].filter(Boolean).join(' · '),
    people: s.people.flatMap((id) => { const p = byId.get(id); return p && !p.hidden ? [{ id, name: personName(p) }] : [] }),
  })), [graph, places, byId])
  const spot = useMemo(() => {
    const place = places.find(p => p.id === mapId)
    if (!place || place.lat === null || place.lon === null) return []
    return [marks.find(m => m.id === place.id) ?? { id: place.id, title: place.name, lat: place.lat, lon: place.lon, people: [] }]
  }, [places, marks, mapId])
  // Written places grouped by the record they mean; a record with no mention still shows.
  const rows = useMemo(() => {
    const byPlace = new Map<string, { place: Place | null; texts: string[]; people: Set<string> }>()
    for (const u of uses) {
      const place = findPlace(u.text, places, u.placeId)
      const k = place?.id ?? `text:${u.text.toLowerCase()}`
      const row = byPlace.get(k) ?? { place, texts: [], people: new Set<string>() }
      row.texts.push(u.text)
      u.people.forEach((id) => row.people.add(id))
      byPlace.set(k, row)
    }
    for (const p of places) if (!byPlace.has(p.id)) byPlace.set(p.id, { place: p, texts: [], people: new Set() })
    const q = filter.trim().toLowerCase()
    return [...byPlace.values()].filter((r) => !q || [...r.texts, r.place?.name ?? '', ...(r.place?.otherNames.map((n) => n.name) ?? [])].some((x) => x.toLowerCase().includes(q)))
      .sort((a, b) => b.people.size - a.people.size)
  }, [uses, places, filter])
  const blank = (name: string): Draft => ({ id: null, name: name.split(',')[0].trim(), kind: '', parentId: null, otherNames: [], lat: null, lon: null, note: '' })
  const twins = useMemo(() => similarPlaces(places), [places])
  const { data: guessData } = usePointGuesses(canEdit)
  const guesses = useMemo(() => new Map((guessData?.guesses ?? []).map((g) => [guessKey(g.placeId, g.text), g])), [guessData])
  // The one with more said about it (a point, a parent) is kept; the other's names join it.
  const merge = async (a: Place, b: Place) => {
    const score = (p: Place) => (p.lat !== null ? 2 : 0) + (p.parentId ? 1 : 0)
    const [keep, drop] = score(b) > score(a) ? [b, a] : [a, b]
    if (!(await confirm(t('Merge “{a}” and “{b}”?').replace('{a}', () => keep.name).replace('{b}', () => drop.name), t('Merge'), t('People\'s cards stay as they are. It can be undone from the history.')))) return
    await api(`places/${keep.id}/merge`, { method: 'POST', json: { from: drop.id } })
    await qc.invalidateQueries({ queryKey: qk.places })
    qc.invalidateQueries({ queryKey: qk.graph })
  }
  const remove = async (p: Place) => {
    if (!(await confirm(t('Delete the place\'s details «{name}»?').replace('{name}', () => p.name), t('Delete'), t('People\'s cards stay as they are. It can be undone from the history.')))) return
    await api(`places/${p.id}`, { method: 'DELETE' })
    qc.invalidateQueries({ queryKey: qk.places })
  }
  return (
    <div className="flex flex-col gap-2">
      <p className="text-ink-soft">{t('Places from the cards. Say what a place was part of and its older names, and search finds people by the old name too.')}</p>
      <Segmented label={t('How to show')} value={view} onChange={setView} options={[['list', t('As a list')], ['map', t('On a map')]]} />
      {view === 'map' && (marks.length
        ? <PlaceMap marks={marks} onPerson={onOpen} className="h-80" />
        : <p className="text-ink-soft">{t('The map is empty for now: no place has a latitude and longitude yet. Add them under a place.')}</p>)}
      {view === 'list' && <>
      <div className="flex gap-2">
        <SearchField className="flex-1" aria-label={t('Find a place')} placeholder={t('Find a place')} value={filter} onValueChange={setFilter} />
        {canEdit && <Button size="sm" variant="secondary" className="flex-none" onClick={() => { setAt('new'); setEditing(blank('')) }}><Plus /> {t('Place')}</Button>}
      </div>
      {editing && at === 'new' && <PlaceForm draft={editing} places={places} onDone={() => setEditing(null)} />}
      {canEdit && twins.length > 0 && (
        // Probably one place entered twice: said once, above the list, with a way to make them one.
        <section className="rounded-md border border-border p-2 text-sm" aria-label={t('Similar places')}>
          <h4 className="font-medium">{t('Similar places')}</h4>
          <p className="text-xs text-ink-soft">{t('One place may have been entered twice. Merging keeps one record with all the names; it can be undone in History.')}</p>
          <ul className="mt-1 flex flex-col gap-1">
            {twins.slice(0, 20).map(([a, b]) => (
              <li key={`${a.id}|${b.id}`} className="flex flex-wrap items-baseline gap-x-2">
                <span className="break-anywhere">{placeChain(a, places).map((x) => x.name).join(' → ')}</span>
                <span className="text-ink-faint">{t('and')}</span>
                <span className="break-anywhere">{placeChain(b, places).map((x) => x.name).join(' → ')}</span>
                <Button type="button" variant="link" size="sm" className="ml-auto" onClick={() => merge(a, b)}>{t('Merge')}</Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {canEdit && guessData && <PointGuessList data={guessData} />}
      {!rows.length && <EmptyState title={t('No places yet.')} />}
      <ul className="flex flex-col">
        {rows.map((r, i) => {
          const place = r.place
          const chain = place ? placeChain(place, places) : []
          const rowKey = place?.id ?? `text:${r.texts[0]}`
          const isEditing = !!editing && at === rowKey
          return (
            <li key={place?.id ?? r.texts[0] + i} className="flex flex-col gap-1 border-b border-border py-2 last:border-0">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className="font-medium break-anywhere">{place ? place.name : r.texts[0]}</span>
                {place?.kind && <span className="text-xs text-ink-soft">{t(place.kind).toLowerCase()}</span>}
                {chain.length > 1 && <span className="text-xs text-ink-soft break-anywhere">{chain.slice(1).map((x) => x.name).join(' → ')}</span>}
                {place && place.lat !== null && place.lon !== null && <Button variant="link" size="xs" leading={MapPin} aria-expanded={mapId === place.id} onClick={() => setMapId(mapId === place.id ? null : place.id)}>{mapId === place.id ? t('Hide the map') : t('on a map')}</Button>}
                <span className="ml-auto text-xs text-ink-faint">{t('People_count')}: {r.people.size}</span>
              </div>
              {place && mapId === place.id && <PlaceMap marks={spot} onPerson={onOpen} className="my-2 h-56" />}
              {place && place.otherNames.length > 0 && <span className="text-xs text-ink-soft break-anywhere">{t('Also')}: {place.otherNames.map((n) => (n.years ? `${n.name} (${n.years})` : n.name)).join(', ')}</span>}
              {r.texts.length > 1 && <span className="text-xs text-ink-faint break-anywhere">{t('Written as')}: {r.texts.join('; ')}</span>}
              {r.people.size > 0 && (
                <span className="flex flex-wrap gap-x-2 text-xs">
                  {[...r.people].slice(0, 8).map((id) => <Button key={id} variant="link" size="xs" className="no-underline hover:underline" onClick={() => onOpen(id)}>{byId.get(id) ? personName(byId.get(id)!) : ''}</Button>)}
                  {r.people.size > 8 && <span className="text-ink-faint">+{r.people.size - 8}</span>}
                </span>
              )}
              {canEdit && !isEditing && (
                <span className="flex gap-3 text-xs text-ink-soft">
                  <ActionButton action={place ? "edit" : "add"} variant="link" size="xs" onClick={() => { setAt(rowKey); setEditing(place ? { ...place } : blank(r.texts[0])) }}>{t(place ? 'Edit' : 'Add details')}</ActionButton>
                  {place && <ActionButton action="delete" variant="link" size="xs" className="no-underline" onClick={() => remove(place)}>{t('Delete')}</ActionButton>}
                </span>
              )}
              {canEdit && !isEditing && !onMap(place) && (() => { const g = guesses.get(guessKey(place?.id ?? null, r.texts[0])); return g ? <PointCandidates guess={g} /> : null })()}
              {isEditing && editing && <PlaceForm draft={editing} places={places} onDone={() => setEditing(null)} />}
            </li>
          )
        })}
      </ul>
      </>}
    </div>
  )
}

/** Where sources are kept: the archive's address and site, and how many sources point to each. */
export function ArchivesTab() {
  const { t, view: graph, canEdit, confirm, notify } = useApp()
  const qc = useQueryClient()
  const asked = useRepositories()
  const list = asked.data ?? []
  const [editing, setEditing] = useState<(Omit<Repository, 'id'> & { id: string | null }) | null>(null)
  const savedArchive = useFormCopy(t('Archive'), editing ? [editing.name, editing.address, editing.url, editing.note].join('\n') : null)
  const uses = useMemo(() => {
    const n = new Map<string, number>()
    for (const p of graph.persons) for (const s of p.sources) if (s.repositoryId) n.set(s.repositoryId, (n.get(s.repositoryId) ?? 0) + 1)
    return n
  }, [graph])
  const save = async () => {
    if (!editing) return
    try {
      const { id, ...body } = editing
      await api(id ? `repositories/${id}` : 'repositories', { method: id ? 'PUT' : 'POST', json: body })
      savedArchive()
      await qc.invalidateQueries({ queryKey: qk.repositories })
      setEditing(null)
    } catch (e) {
      notify(`${t('Not saved_failed')}: ${(e as Error).message}`)
    }
  }
  const remove = async (r: Repository) => {
    if (!(await confirm(t('Delete archive «{name}»?').replace('{name}', () => r.name), t('Delete'), t('Sources stay, without the archive. It can be undone from the history.')))) return
    await api(`repositories/${r.id}`, { method: 'DELETE' })
    qc.invalidateQueries({ queryKey: qk.repositories })
  }
  const form = editing && (
    <div className="flex flex-col gap-2 rounded-lg border border-border bg-white p-3">
      <Field label={t('Title_name')}><Input value={editing.name} placeholder={t('For example, State Archive of Tver Region')} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></Field>
      <Field label={t('Address')}><Input value={editing.address} onChange={(e) => setEditing({ ...editing, address: e.target.value })} /></Field>
      <Field label={t('Website')}><Input value={editing.url} placeholder="https://…" onChange={(e) => setEditing({ ...editing, url: e.target.value })} /></Field>
      <Field label={t('Note')}><Textarea rows={2} value={editing.note} placeholder={t('For example, how to order a copy')} onChange={(e) => setEditing({ ...editing, note: e.target.value })} /></Field>
      <div className="flex gap-2"><Button size="sm" disabled={!editing.name.trim()} onClick={save}>{t('Save')}</Button><Button size="sm" variant="secondary" onClick={() => setEditing(null)}>{t('Cancel')}</Button></div>
    </div>
  )
  return (
    <div className="flex flex-col gap-2">
      <p className="text-ink-soft">{t('Where sources are kept. Choose an archive for a source on a person\'s card, and it shows here.')}</p>
      {canEdit && !editing && <Button size="sm" variant="secondary" className="self-start" onClick={() => setEditing({ id: null, name: '', address: '', url: '', note: '' })}><Plus /> {t('Archive')}</Button>}
      {editing && !editing.id && form}
      {unanswered(asked) ? <NoAnswer query={asked} /> : !list.length && !editing && <EmptyState title={t('No archives yet.')} />}
      <ul className="flex flex-col">
        {list.map((r) => (
          <li key={r.id} className="flex flex-col gap-0.5 border-b border-border py-2 last:border-0">
            <div className="flex flex-wrap items-baseline gap-2"><span className="font-medium break-anywhere">{r.name}</span><span className="ml-auto text-xs text-ink-faint">{t('Sources')}: {uses.get(r.id) ?? 0}</span></div>
            {r.address && <span className="text-xs text-ink-soft break-anywhere">{r.address}</span>}
            {/^https?:\/\//i.test(r.url) && <a className="inline-flex items-center gap-0.5 self-start text-xs text-ink-soft underline break-all" href={r.url} target="_blank" rel="noreferrer noopener">{r.url} <ExternalLink size={11} /></a>}
            {r.note && <span className="text-xs break-anywhere">{r.note}</span>}
            {canEdit && editing?.id !== r.id && <span className="flex gap-3 text-xs text-ink-soft"><ActionButton action="edit" variant="link" size="xs" onClick={() => setEditing({ ...r })}>{t('Edit')}</ActionButton><ActionButton action="delete" variant="link" size="xs" className="no-underline" onClick={() => remove(r)}>{t('Delete')}</ActionButton></span>}
            {editing?.id === r.id && form}
          </li>
        ))}
      </ul>
    </div>
  )
}
