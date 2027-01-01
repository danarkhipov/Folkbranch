'use client'
import { may } from '@/lib/access/policy'
import { FileInput } from '@/components/ui/file-input'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, TriangleAlert, Upload } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { api, apiMade, useApp, refreshAfter } from '@/lib/client'
import { COLUMN_FIELDS, detectKind, guessMapping, jsonToTable, MAX_TREE_CHARS, MAX_TREE_MB, parseCsv, rowsToText, sheetCell, type ColumnField, type ImportKind, type Mapping } from '@/lib/import-formats'
import { placesOffMap } from '@/lib/places'
import type { Place } from '@/lib/types'
import { familyWords, peopleWords } from '@/lib/names'
import { matchFiles, splitDropped, type FileLink, type FilePerson } from '@/lib/import-files'
import { parseFamilyText, planFamilyText } from '@/lib/textformat'
import { MiniGraph, PlanSummary } from './text-dialog'
import { Select } from '@/components/ui/select'
import { PersonPicker } from './person-picker'
import { Loader } from '@/components/ui/loader'
import { Button } from '@/components/ui/button'
import { ChoiceGroup, ChoiceCard } from '@/components/ui/choice-card'
import { CloseButton } from '@/components/ui/icon-button'
import { qk } from '@/lib/query-keys'
import { ExportButton, ExportProgress, useKeptExportStore, useRunning } from '@/components/ui/export-progress'
import type { ExportRun } from '@/lib/export/progress'
import { importRetry } from '@/lib/import-retry'
import { isStaleChunk } from '@/lib/sync/version'
import { decodeText, type TextEncoding } from '@/lib/gedcom-encoding'
import { unreadSummary } from '@/lib/gedcom-unread'
import { ImportEncoding, ImportLoops, type FileLoop } from './import-notes'
import { Notice } from '@/components/ui/notice'

const KIND_LABEL: Record<ImportKind, string> = { gedcom: 'GEDCOM', gramps: 'Gramps XML', table: 'CSV table', xlsx: 'Excel table', json: 'JSON', text: 'text format' }

type Loaded =
  | { kind: 'gedcom'; name: string; text: string; format?: 'gramps'; preview: { version: string; format?: 'gedcom' | 'gramps'; persons: number; families: number; sample: string[]; existing: number; unread: { tag: string; count: number; kept?: boolean }[]; points?: number; inArchive: number; matched: number; added: number; newLinks: number; knownLinks: number; people: FilePerson[]; media: FileLink[]; loops?: FileLoop[]; mergeLoops?: FileLoop[]; pairs: { xref: string; file: string; fileYear: number | null; card: string; cardYear: number | null }[] } }
  | { kind: 'text'; name: string; text: string }
  | { kind: 'table' | 'xlsx' | 'json'; name: string; headers: string[]; rows: string[][] }

/**
 * The words of a picked file, in whatever encoding it was written. A .gramps file is gzipped XML; one saved unpacked
 * is read as it is. Null when the file is larger than the app reads.
 */
async function fileText(f: File, chosen?: TextEncoding) {
  if (f.size > MAX_TREE_CHARS * 2) return null
  let bytes = new Uint8Array(await f.arrayBuffer())
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = new Uint8Array(await new Response(f.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
  const read = decodeText(bytes, chosen)
  return read.text.length > MAX_TREE_CHARS ? null : read
}

/** One way in for every format: pick or drop a file, see what will change, then decide. */
export function ImportDialog({ open, files, onOpenChange }: { open: boolean; files?: File[] | null; onOpenChange: (v: boolean) => void }) {
  const { t, lang, graph, familyName, notify, undoEntry, confirm } = useApp()
  const qc = useQueryClient()
  const input = useRef<HTMLInputElement>(null)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [mapping, setMapping] = useState<Mapping>([])
  const [choices, setChoices] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const store = useKeptExportStore('import')
  const busy = useRunning(store) !== null
  const [over, setOver] = useState(false)
  const [mode, setMode] = useState<'add' | 'merge' | 'replace'>('merge')
  const [reading, setReading] = useState(false)
  // Photos and other files that came with the tree, and who a person said each one is of.
  const [extra, setExtra] = useState<File[]>([])
  const [chosen, setChosen] = useState<Record<string, string>>({})
  const more = useRef<HTMLInputElement>(null)
  // The encoding the file was read in, kept when it is one a person may need to change.
  const [coding, setCoding] = useState<{ file: File; encoding: TextEncoding; sure: boolean } | null>(null)

  const reset = () => { setLoaded(null); setMapping([]); setChoices({}); setError(''); setMode('merge'); setExtra([]); setChosen({}); setCoding(null) }
  useEffect(() => { if (open) { reset(); store.reset() } }, [open, store])

  /** `encoding`: the person chose another one for the same file, so the rest of the dialog stays as it is. */
  const read = async (f: File, encoding?: TextEncoding) => {
    if (encoding) { setLoaded(null); setError('') } else reset()
    setReading(true)
    try {
      if (detectKind(f.name, '') === 'xlsx') {
        const { readSheet } = await importRetry(() => import('read-excel-file/browser'))
        const sheet = (await readSheet(f)).map((r) => r.map(sheetCell)).filter((r) => r.some(Boolean))
        if (sheet.length < 2) throw new Error(t('The table has no rows with people'))
        setMapping(guessMapping(sheet[0]))
        return setLoaded({ kind: 'xlsx', name: f.name, headers: sheet[0], rows: sheet.slice(1) })
      }
      const decoded = await fileText(f, encoding)
      if (!decoded) return setError(t('The file is larger than {n} MB, the largest this app reads').replace('{n}', String(MAX_TREE_MB)))
      const { text } = decoded
      const kind = detectKind(f.name, text.slice(0, 4000))
      if (encoding || !decoded.sure || !decoded.encoding.startsWith('utf')) setCoding({ file: f, encoding: decoded.encoding, sure: decoded.sure })
      // Unpacked and decoded here, so the server gets the same words either way.
      if (kind === 'gramps') return setLoaded({ kind: 'gedcom', format: 'gramps', name: f.name, text, preview: await api('gedcom/preview', { method: 'POST', body: text }) })
      if (kind === 'gedcom') return setLoaded({ kind, name: f.name, text, preview: await api('gedcom/preview', { method: 'POST', body: text }) })
      if (kind === 'text') return setLoaded({ kind, name: f.name, text })
      if (kind === 'xlsx') return
      const table = kind === 'json' ? jsonToTable(text) : (() => { const rows = parseCsv(text); return rows.length > 1 ? { headers: rows[0], rows: rows.slice(1) } : null })()
      if (!table) throw new Error(t(kind === 'json' ? 'No list of people in this JSON' : 'The table has no rows with people'))
      setMapping(guessMapping(table.headers))
      setLoaded({ kind, name: f.name, ...table })
    } catch (e) {
      setError(isStaleChunk(e) ? t('This did not load. Check the connection.') : `${t('Could not read the file')}: ${(e as Error).message}`)
    } finally {
      setReading(false)
    }
  }
  /** Every file dropped or picked: the tree is read, the rest wait to be matched to people. */
  const take = (list: File[]) => {
    const { tree, rest } = splitDropped(list)
    if (tree) { void read(tree); setExtra(rest); return }
    if (loaded?.kind === 'gedcom') setExtra((e) => [...e, ...list])
    else setError(t('No tree file: add a GEDCOM or Gramps file, a table or text'))
  }
  useEffect(() => { if (open && files?.length) take(files) }, [open, files]) // eslint-disable-line react-hooks/exhaustive-deps

  const tree = loaded?.kind === 'gedcom' ? loaded.preview : null
  // The people of the file, not yet of the archive: a name and a year, no face.
  const filePeople = useMemo(() => (tree?.people ?? []).map((p) => ({ id: p.xref, name: p.name, years: p.year ? String(p.year) : '', search: `${p.name} ${p.year ?? ''}` })), [tree])
  const key = (f: File) => `${f.name}:${f.size}`
  const matches = useMemo(() => (tree ? matchFiles(extra.map((f) => ({ name: f.name, path: (f as File & { webkitRelativePath?: string }).webkitRelativePath || undefined })), tree.people, tree.media, lang) : []), [extra, tree, lang])
  /** Who each file goes to: the match, or what a person chose. */
  const owners = (i: number) => (chosen[key(extra[i])] === 'skip' ? [] : chosen[key(extra[i])] ? [chosen[key(extra[i])]] : matches[i]?.xrefs ?? [])
  const attached = extra.filter((_, i) => owners(i).length).length

  const table = loaded && 'rows' in loaded ? loaded : null
  const named = mapping.includes('name') || mapping.includes('given') || mapping.includes('surname')
  const built = useMemo(() => (table && named ? rowsToText(table.rows, mapping, familyName, table.headers) : null), [table, mapping, named, familyName])
  // The archive's own places, to say before the import which towns the map will not have yet.
  const { data: places } = useQuery({ queryKey: qk.places, queryFn: () => api<Place[]>('places'), enabled: !!table })
  const filePlaces = useMemo(() => {
    if (!table) return []
    const fields = new Set<ColumnField>(['birthPlace', 'deathPlace', 'residencePlace', 'residencePlace2', 'residencePlace3'])
    return table.rows.flatMap((row) => mapping.flatMap((f, i) => (f && fields.has(f) ? [row[i] ?? ''] : [])).map((x) => x.trim())).filter(Boolean)
  }, [table, mapping])
  const offMap = useMemo(() => (places ? placesOffMap(filePlaces, places) : []), [places, filePlaces])
  const text = loaded?.kind === 'text' ? loaded.text : built?.text ?? ''
  const plan = useMemo(() => (text ? planFamilyText(parseFamilyText(text), graph, choices) : null), [text, graph, choices])
  const ready = loaded?.kind === 'gedcom' ? true : !!plan && !plan.errors.length && !plan.ambiguous.length && plan.ops.length > 0

  /** Files go up after the tree, three at a time, each to the people it belongs to. Returns the names that failed. */
  const sendFiles = async (ids: Record<string, string>, { signal, step }: ExportRun) => {
    const jobs = extra.flatMap((f, i) => { const who = owners(i).map((x) => ids[x]).filter(Boolean); return who.length ? [{ f, who }] : [] })
    if (!jobs.length) return []
    const failed: string[] = []
    let done = 0
    // The tree is in by now; only the sending of the files after it can be stopped.
    const say = () => step({ label: t('Uploading files'), done, total: jobs.length }, { cancellable: true })
    say()
    let next = 0
    const worker = async () => {
      while (next < jobs.length) {
        const { f, who } = jobs[next++]
        if (signal.aborted) { failed.push(f.name); continue }
        try {
          const form = new FormData()
          form.set('file', f)
          form.set('personId', who[0])
          const m = await api<{ id: string }>('media', { body: form })
          for (const other of who.slice(1)) await api(`media/${m.id}/tags`, { json: { personId: other } })
        } catch { failed.push(f.name) }
        done++
        if (!signal.aborted) say()
      }
    }
    await Promise.all([worker(), worker(), worker()])
    return failed
  }

  const apply = async () => {
    // Replacing the tree takes every card away, so it is asked once more with the count, as a delete is.
    if (loaded?.kind === 'gedcom' && loaded.preview.inArchive && mode === 'replace'
      && !(await confirm(t('Replace the tree? {n} will be deleted.').replace('{n}', () => peopleWords(loaded.preview.inArchive, lang)), t('Replace the tree'), t('Only what is in the file will remain. You can bring it back in History.')))) return
    setError('')
    const first = { label: t('Adding people from the file…') }
    // Failures are said by the dialog's own line: only the progress of this one is drawn by the shared panel.
    await store.run(async (job) => {
      try {
        let ids: Record<string, string> = {}
        let made: string | null = null
        if (loaded?.kind === 'gedcom') {
          const done = await apiMade<{ ids?: Record<string, string> }>(`gedcom/import?mode=${loaded.preview.inArchive ? mode : 'add'}`, { method: 'POST', body: loaded.text })
          ids = done.data.ids ?? {}
          made = done.historyId
        } else made = (await apiMade('text/import', { json: { text, resolutions: choices } })).historyId
        const failed = await sendFiles(ids, job)
        await refreshAfter(qc)
        if (failed.length) setError(`${t('The tree is loaded, but these files failed')}: ${failed.slice(0, 5).join(', ')}${failed.length > 5 ? ` (+${failed.length - 5})` : ''}`)
        else {
          onOpenChange(false)
          notify(t('Import finished'), made ? [{ label: t('Undo'), run: () => void undoEntry(made) }] : [])
        }
      } catch (e) {
        setError((e as Error).message)
      }
      return {}
    }, { key: 'import', first, cancellable: false })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="file" className="max-h-[calc(var(--app-h)-64px)] flex flex-col gap-3 text-sm">
        <DialogTitle>{t('Add people from a file')}</DialogTitle>
        <FileInput ref={input} multiple onChange={(e) => { const list = [...(e.target.files ?? [])]; e.target.value = ''; if (list.length) take(list) }} />
        <FileInput ref={more} multiple onChange={(e) => { const list = [...(e.target.files ?? [])]; e.target.value = ''; if (list.length) setExtra((x) => [...x, ...list]) }} />

        {reading && <Loader className="flex-col gap-3 text-ink-soft py-6 justify-center" label={t('Reading the file…')} />}

        {!loaded && !reading && (
          <Button variant="bare"
            className={`rounded-xl border-2 border-dashed px-6 py-12 flex flex-col items-center gap-2 transition-colors ${over ? 'border-ink bg-muted' : 'border-border hover:border-ink-faint'}`}
            onClick={() => input.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setOver(true) }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); e.stopPropagation(); setOver(false); const list = [...e.dataTransfer.files]; if (list.length) take(list) }}
          >
            <Upload size={22} className="text-ink-soft" />
            <span className="font-medium">{t('Drop files here or choose them')}</span>
            <span className="text-ink-soft">{t('The tree file (GEDCOM, Gramps, table, text) and, if you have them, the photos and documents that go with it')}</span>
          </Button>
        )}

        {loaded && (
          <p className="flex flex-wrap items-center gap-2">
            <b className="font-medium truncate max-w-[60%]">{loaded.name}</b>
            <span className="rounded-full bg-muted px-2 text-xs text-ink-soft">{t(KIND_LABEL[loaded.kind === 'gedcom' && loaded.format ? loaded.format : loaded.kind])}</span>
            <Button variant="link" size="sm" onClick={reset}>{t('Another file')}</Button>
          </p>
        )}

        {coding && !reading && <ImportEncoding encoding={coding.encoding} sure={coding.sure} onChange={(v) => void read(coding.file, v)} />}

        {table && (
          <section className="flex flex-col gap-1.5">
            <h4 className="text-xs text-ink-soft">{t('What the columns hold')} · {t('rows')}: {table.rows.length}</h4>
            <div className="overflow-auto rounded-lg border border-border max-h-64">
              <table className="text-xs border-collapse w-full">
                <thead className="sticky top-0 bg-muted">
                  <tr>{table.headers.map((h, i) => (
                    <th key={i} className="p-1.5 text-left font-normal whitespace-nowrap align-top">
                      <div className="text-ink-soft mb-1">{h || '—'}</div>
                      <Select size="sm" aria-label={h} value={mapping[i] ?? ''} onChange={(v) => setMapping(mapping.map((m, j) => (j === i ? (v as ColumnField) : m === v ? '' : m)))} options={COLUMN_FIELDS.map(([f, label]) => ({ value: f, label: t(label) }))} />
                    </th>
                  ))}</tr>
                </thead>
                <tbody>{table.rows.slice(0, 4).map((r, i) => <tr key={i} className="border-t border-border">{table.headers.map((_, j) => <td key={j} className={`p-1.5 whitespace-nowrap max-w-48 truncate ${mapping[j] ? '' : 'text-ink-faint'}`}>{r[j]}</td>)}</tr>)}</tbody>
              </table>
            </div>
            {!named && <Notice>{t('Choose the column with the name')}</Notice>}
            {built?.warnings.map((w) => <p key={w.key} className="text-xs text-rust"><TriangleAlert size={12} className="me-1 inline -mt-0.5" aria-hidden /> {t(w.key)}: {w.detail}</p>)}
            {offMap.length > 0 && (
              <p className="text-xs text-rust" data-testid="import-off-map">
                <TriangleAlert size={12} className="me-1 inline -mt-0.5" aria-hidden /> {t('Not on the map until these places have coordinates')}: {offMap.join(', ')}
              </p>
            )}
          </section>
        )}

        {loaded?.kind === 'gedcom' && <GedcomPlan preview={loaded.preview} mode={mode} onMode={setMode} withFiles={attached > 0} />}

        {loaded?.kind === 'gedcom' && (
          <section className="flex flex-col gap-1.5" data-testid="files-with-tree">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-xs text-ink-soft">{t('Photos and files for people')}{extra.length ? ` · ${t('will be attached')}: ${attached} ${t('of')} ${extra.length}` : ''}</h4>
              <Button variant="link" size="sm" onClick={() => more.current?.click()}>{t('Add files')}</Button>
            </div>
            {!extra.length && <p className="text-xs text-ink-faint">{loaded.preview.media.length ? `${t('File links in the tree')}: ${loaded.preview.media.length}. ` : ''}{t('A file goes to a person if the tree names it, if its name holds the person\'s number from the tree (P012) or their given name and surname. The others can be chosen by hand.')}</p>}
            {extra.length > 0 && (
              <ul className="max-h-48 overflow-auto rounded-md border border-border bg-paper text-xs divide-y divide-border">
                {extra.map((f, i) => {
                  const who = owners(i)
                  const name = (x: string) => tree?.people.find((p) => p.xref === x)?.name ?? x
                  return (
                    <li key={key(f) + i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2 px-2 py-1">
                      <span className="truncate" title={f.name}>{f.name}</span>
                      {who.length ? <span className="truncate text-ink-soft">→ {who.map(name).join(', ')}</span> : (
                        <PersonPicker size="sm" aria-label={f.name} placeholder={t('Choose a person…')} value={chosen[key(f)] ?? ''} onChange={(v) => setChosen({ ...chosen, [key(f)]: v })} items={filePeople} extra={[{ id: '', label: t('Not chosen') }]} />
                      )}
                      <CloseButton size="inline" action="remove" className="text-ink-faint hover:text-ink" label={t('Remove')} onClick={() => setExtra(extra.filter((_, j) => j !== i))} />
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        )}

        {plan && text && (
          <div className="grid md:grid-cols-2 gap-3">
            <div className="h-56 rounded-lg bg-paper border border-border overflow-hidden"><MiniGraph text={text} /></div>
            <div className="flex flex-col gap-1 max-h-56 overflow-auto"><PlanSummary plan={plan} choices={choices} onChoose={setChoices} /></div>
          </div>
        )}

        {error && <Notice>{error}</Notice>}
        {busy && <ExportProgress store={store} t={t} lang={lang} />}
        {loaded && (
          <div className="flex items-center justify-end gap-2">
            <span className="mr-auto text-xs text-ink-faint">{t('One action undoes the import')}</span>
            <Button variant="secondary" onClick={() => onOpenChange(false)}>{t('Cancel')}</Button>
            <ExportButton store={store} id="import" variant="primary" disabled={!ready} busy={t('Working…')} onClick={() => void apply()}>{loaded?.kind === 'gedcom' && loaded.preview.inArchive && mode === 'replace' ? t('Replace the tree') : loaded?.kind === 'gedcom' && loaded.preview.inArchive && mode === 'merge' ? t('Merge') : t('Import')}</ExportButton>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

type Preview = Extract<Loaded, { kind: 'gedcom' }>['preview']

/** What loading the file does to a tree that is not empty, said before anything changes. */
function GedcomPlan({ preview: p, mode, onMode, withFiles }: { preview: Preview; mode: 'add' | 'merge' | 'replace'; onMode: (m: 'add' | 'merge' | 'replace') => void; withFiles: boolean }) {
  const { t, lang, me } = useApp()
  const empty = p.inArchive === 0
  const unread = unreadSummary(p.unread.filter((u) => !(withFiles && u.tag === 'OBJE')))
  const named = (list: typeof unread) => list.map((u) => `${u.words ? t(u.words) : u.tag} (${u.count})`).join(', ')
  const kept = unread.filter((u) => u.kept), left = unread.filter((u) => !u.kept)
  type M = 'add' | 'merge' | 'replace'
  const modes: [M, string, string][] = [
    ['merge', 'Merge', 'People already here are not repeated: cards merge and gaps are filled.'],
    ['add', 'Add as new', 'Everything in the file becomes separate cards; repeats are possible.'],
  ]
  if (may(me, 'tree.replace')) modes.push(['replace', 'Replace everything', 'The current tree is deleted; what is in the file stays.'])
  return (
    <div className="rounded-lg bg-muted p-3 flex flex-col gap-2">
      <p>{t('In the file')}: <b>{peopleWords(p.persons, lang)}</b>, <b>{familyWords(p.families, lang)}</b> <span className="text-ink-faint">({p.format === 'gramps' ? p.version : `GEDCOM ${p.version}`})</span>
        {!empty && <> · {t('In the archive now')}: <b>{peopleWords(p.inArchive, lang)}</b></>}</p>
      <p className="text-xs text-ink-soft truncate">{p.sample.join(', ')}</p>
      {!empty && (
        <>
          <ChoiceGroup label={t('What to do with the tree')} columns={3} value={mode} onChange={(id) => onMode(id as typeof mode)}>
            {modes.map(([id, title, hint]) => <ChoiceCard key={id} value={id} title={t(title)} description={t(hint)} danger={id === 'replace'} />)}
          </ChoiceGroup>
          {mode === 'merge' && (
            <div className="flex flex-col gap-2" data-testid="merge-scheme">
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <span className="rounded-md bg-paper border border-border p-1.5"><b className="block text-base">{p.matched}</b>{t('merge into existing')}</span>
                <span className="rounded-md bg-paper border border-border p-1.5"><b className="block text-base">{p.added}</b>{t('added as new')}</span>
                <span className="rounded-md bg-paper border border-border p-1.5"><b className="block text-base">{p.newLinks}</b>{t('new links')}</span>
              </div>
              {p.pairs.length > 0 && (
                <ul className="max-h-40 overflow-auto rounded-md border border-border bg-paper text-xs divide-y divide-border">
                  {p.pairs.map((x) => (
                    <li key={x.xref} className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-2 py-1">
                      <span className="truncate">{x.file}{x.fileYear ? ` · ${x.fileYear}` : ''} <span className="text-ink-faint">{t('in the file')}</span></span>
                      <ArrowRight size={12} className="text-ink-faint" />
                      <span className="truncate">{x.card}{x.cardYear ? ` · ${x.cardYear}` : ''} <span className="text-ink-faint">{t('in the archive')}</span></span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-xs text-ink-soft">{t('A match is found by name, surname, sex and birth year. Doubtful ones are not touched: they are added as new.')}</p>
            </div>
          )}
          {mode === 'replace' && <Notice>{t('All current cards, links and texts about people are deleted. Photos stay, without tags. Accounts are unlinked from cards. You can undo right after.')}</Notice>}
        </>
      )}
      <ImportLoops loops={(!empty && mode === 'merge' ? p.mergeLoops : p.loops) ?? []} />
      {!!p.points && <p className="text-xs text-ink-soft">{t('Map points for places')}: {p.points}. {t('Places without a point in the archive will get them; points already set are not changed.')}</p>}
      {kept.length > 0 && <p className="text-xs text-ink-soft" data-testid="import-kept">{t('Kept for editors as a story “From the file” on each person')}: {named(kept)}</p>}
      {left.length > 0 && <p className="text-xs text-rust" data-testid="import-unread"><TriangleAlert size={12} className="me-1 inline -mt-0.5" aria-hidden /> {t('Will not be imported')}: {named(left)}</p>}
    </div>
  )
}
