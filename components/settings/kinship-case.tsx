'use client'
import { FileInput } from '@/components/ui/file-input'
import { useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { FolderOpen, TriangleAlert, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Section } from '@/components/ui/section'
import { api, apiMade, useApp, refreshAfter } from '@/lib/client'
import { Notice } from '@/components/ui/notice'

interface Preview { people: number; already: number; updated: number; parents: number; unions: number; proved: number; candidates: number; openRelations: number; leftOut: number; living: number; disputed: number; broken: number; trimmed: number; leftOff: LeftOff[] }
interface LeftOff { caseId: string; name: string; facts: number; sources: number }
interface Files { caseId: string; persons: string; relationships?: string; claims?: string; artifacts?: string }

const NAMES: Record<string, keyof Files> = { 'person-register.csv': 'persons', 'relationship-register.csv': 'relationships', 'claims-register.csv': 'claims', 'artifact-register.csv': 'artifacts' }
const depth = (f: File) => f.webkitRelativePath.split('/').length

/** Who did not get everything of the case onto the card, and how much stayed out. */
function LeftOffList({ title, people }: { title: string; people: LeftOff[] }) {
  const { t } = useApp()
  if (!people.length) return null
  return (
    <div className="text-rust">
      <p><TriangleAlert size={12} className="me-1 inline -mt-0.5" aria-hidden /> {title}:</p>
      <ul className="max-h-40 overflow-y-auto ps-4">
        {people.map((p) => <li key={p.caseId}>{p.name} ({p.caseId}). {t('Facts')}: {p.facts}. {t('Sources_plural')}: {p.sources}.</li>)}
      </ul>
    </div>
  )
}

/** A folder from the kinship research skill: what was proved goes on the chart, the rest stays a note on the card. */
export function KinshipCase() {
  const { t, notify, undoEntry } = useApp()
  const qc = useQueryClient()
  const input = useRef<HTMLInputElement>(null)
  const [files, setFiles] = useState<Files | null>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [missed, setMissed] = useState<LeftOff[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const pick = async (list: File[]) => {
    setError('')
    setPreview(null)
    setFiles(null)
    setMissed([])
    // The case's own registers, not a copy in a subfolder.
    const near = [...list].sort((a, b) => depth(a) - depth(b))
    const read: Partial<Files> = {}
    for (const f of near) {
      const key = NAMES[f.name]
      if (key && !read[key]) read[key] = await f.text()
    }
    if (!read.persons) return setError(t('This folder has no person-register.csv. Choose a case folder.'))
    const intake = near.find((f) => f.name === 'case-intake.yaml')
    const named = intake && /^case_id:\s*["']?([^"'\n#]*)/m.exec(await intake.text())?.[1].trim()
    read.caseId = named || near[0].webkitRelativePath.split('/')[0] || near[0].name
    try {
      setPreview(await api<Preview>('case/preview', { json: read }))
      setFiles(read as Files)
    } catch (x) {
      setError(String((x as Error).message ?? x))
    }
  }
  const run = async () => {
    setBusy(true)
    try {
      const { data, historyId } = await apiMade<{ leftOff: LeftOff[] }>('case/import', { json: files })
      setMissed(data.leftOff)
      await refreshAfter(qc, ['family'])
      notify(t('Case added'), historyId ? [{ label: t('Undo'), run: () => void undoEntry(historyId) }] : [])
      setFiles(null)
      setPreview(null)
    } catch (x) {
      setError(String((x as Error).message ?? x))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Section title={t('Add a research case')} description={t('A folder of family research made with ex-ussr-kinship-research. Possible relatives stay separate cards, and unproved relations stay notes, off the chart.')}>
      <FileInput ref={input} webkitdirectory="" multiple aria-label={t('Choose the case folder')} onChange={(e) => { const list = Array.from(e.target.files ?? []); e.target.value = ''; void pick(list) }} />
      <Button variant="secondary" className="self-start" onClick={() => input.current?.click()}><FolderOpen /> {t('Choose the case folder')}</Button>
      {preview && (
        <div role="status" className="flex flex-col gap-1 rounded-lg bg-muted p-3 text-xs leading-snug">
          <p>{t('New cards')}: <b>{preview.people}</b>. {t('Living or unknown among them')}: {preview.living}. {t('Candidates')}: {preview.candidates}.</p>
          {preview.already > 0 && <p>{t('Already in the archive')}: {preview.already}. {t('Will gain new details')}: {preview.updated}. {t('What you wrote will not be replaced')}.</p>}
          <p>{t('Parent and child lines on the chart')}: {preview.parents}, {t('couples')}: {preview.unions}.{preview.proved > 0 ? ` ${t('Relations that become confirmed')}: ${preview.proved}.` : ''}</p>
          <p>{t('Relations kept as notes')}: {preview.openRelations}. {t('Rejected in the case, left out')}: {preview.leftOut}.</p>
          {preview.disputed > 0 && <p className="text-rust"><TriangleAlert size={12} className="me-1 inline -mt-0.5" aria-hidden /> {t('The case contradicts relations already on the chart. They stay, so check them yourself')}: {preview.disputed}</p>}
          {preview.broken > 0 && <p className="text-rust"><TriangleAlert size={12} className="me-1 inline -mt-0.5" aria-hidden /> {t('Relations with people missing from the case list will not come over')}: {preview.broken}</p>}
          {preview.trimmed > 0 && <p className="text-rust"><TriangleAlert size={12} className="me-1 inline -mt-0.5" aria-hidden /> {t('Cards that did not fit whole were shortened')}: {preview.trimmed}</p>}
          <LeftOffList title={t('Will not fit on the card and will not be added')} people={preview.leftOff} />
          <Button size="sm" className="mt-1 self-start" disabled={busy || !(preview.people || preview.updated || preview.parents || preview.unions || preview.proved)} onClick={run}><Upload /> {t('Add to the archive')}</Button>
        </div>
      )}
      {missed.length > 0 && <div role="status" className="rounded-lg bg-muted p-3 text-xs leading-snug"><LeftOffList title={t('Did not fit on the card and was not added')} people={missed} /></div>}
      {error && <Notice>{error}</Notice>}
    </Section>
  )
}
