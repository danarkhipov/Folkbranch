'use client'
// Choosing a paragraph's source from the person's sources, or adding one.
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useT } from '@/lib/client'
import type { useParagraphMarks } from './use-paragraph-marks'

export function SourceDialog({ marks }: { marks: ReturnType<typeof useParagraphMarks> }) {
  const t = useT()
  const { sources, sourceFor, setSourceFor, newSource, setNewSource, cite, createSource } = marks
  return (
      <Dialog open={sourceFor !== null} onOpenChange={(o) => { if (!o) setSourceFor(null) }}>
        <DialogContent className="gap-2 text-sm" onCloseAutoFocus={(e) => e.preventDefault()}>
          <DialogTitle className="font-sans text-base font-semibold">{sourceFor?.edit ? t('Edit source…') : t('Add source…')}</DialogTitle>
          <div className="flex max-h-[min(320px,calc(var(--app-h)*.45))] flex-col gap-1 overflow-auto">
            {sources.filter((s) => s.id).map((s) => <Button variant="bare" key={s.id} className="break-anywhere rounded px-2 py-1.5 text-left hover:bg-muted" onClick={() => sourceFor && cite(sourceFor.id, s.id!, s.title || t('Untitled'))}>{s.title || t('Untitled')}</Button>)}
            {!sources.some((s) => s.id) && <p className="px-2 py-1 text-xs text-ink-faint">{t('This person has no sources yet')}</p>}
          </div>
          <form className="flex gap-1 border-t border-border pt-2" onSubmit={(e) => { e.preventDefault(); createSource() }}>
            <div className="min-w-0 flex-1"><Input value={newSource} onChange={(e) => setNewSource(e.target.value)} placeholder={t('New source')} aria-label={t('New source')} /></div>
            <Button type="submit" variant="secondary" className="flex-none" disabled={marks.creating || !newSource.trim()}>{t('Add')}</Button>
          </form>
        </DialogContent>
      </Dialog>
  )
}
