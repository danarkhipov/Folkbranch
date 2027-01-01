'use client'
// What the import dialog asks or warns about before anything changes: the encoding of the file, and parent links that
// would make someone their own ancestor.
import { TriangleAlert } from 'lucide-react'
import { Select } from '@/components/ui/select'
import { useT } from '@/lib/client'
import { TEXT_ENCODINGS, type TextEncoding } from '@/lib/gedcom-encoding'

export function ImportEncoding({ encoding, sure, onChange }: { encoding: TextEncoding; sure: boolean; onChange: (v: TextEncoding) => void }) {
  const t = useT()
  const names: Record<TextEncoding, string> = {
    'utf-8': 'UTF-8', 'utf-16le': 'UTF-16 LE', 'utf-16be': 'UTF-16 BE', ansel: 'ANSEL',
    'windows-1251': t('Windows-1251 (Cyrillic)'), 'windows-1252': t('Windows-1252 (Western European)'), 'windows-1250': t('Windows-1250 (Central European)'),
    'koi8-r': t('KOI8-R (Cyrillic)'), ibm866: t('CP866 (DOS, Cyrillic)'),
  }
  return (
    <div className="flex flex-col gap-1" data-testid="import-encoding">
      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
        {t('Text encoding')}
        <Select size="sm" searchable={false} className="w-72 max-w-full" aria-label={t('Text encoding')} value={encoding} onChange={(v) => onChange(v as TextEncoding)} options={TEXT_ENCODINGS.map((e) => ({ value: e, label: names[e] }))} />
      </div>
      {!sure && <p className="text-xs text-rust"><TriangleAlert size={12} className="me-1 inline -mt-0.5" aria-hidden /> {t('The letters of this file can be read more than one way. Check the names and choose another encoding if they look wrong.')}</p>}
    </div>
  )
}

export interface FileLoop { parent: string; child: string; through: string[] }

/** A long line of descent is shown by its two ends. */
const chain = (names: string[]) => (names.length > 8 ? [...names.slice(0, 4), '…', ...names.slice(-3)] : names).join(' → ')

export function ImportLoops({ loops }: { loops: FileLoop[] }) {
  const t = useT()
  if (!loops.length) return null
  return (
    <div className="text-xs flex flex-col gap-1" data-testid="import-loops">
      <p className="text-rust"><TriangleAlert size={12} className="me-1 inline -mt-0.5" aria-hidden /> {t('These parent links would make someone their own ancestor. They will not be imported; everything else will.')}</p>
      <ul className="max-h-32 overflow-auto rounded-md border border-border bg-paper divide-y divide-border">
        {loops.slice(0, 50).map((l, i) => (
          <li key={i} className="px-2 py-1">
            <p>{t('{parent} is not added as a parent of {child}').replace('{parent}', () => l.parent).replace('{child}', () => l.child)}</p>
            <p className="text-ink-soft">{t('The loop: {names}').replace('{names}', () => chain([...l.through, l.through[0]]))}</p>
          </li>
        ))}
      </ul>
      {loops.length > 50 && <p className="text-ink-soft">+{loops.length - 50}</p>}
    </div>
  )
}
