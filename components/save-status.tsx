'use client'
// What the page editor says about saving, in the kit's own parts: a calm line while it saves, a quiet "Saved", and when something
// is wrong, what happened to the text and what can be done: retry, copy the text out, sign in again, or choose between two versions.
// One live region carries the status for screen readers.
import { useEffect, useMemo, useState } from 'react'
import { Check, CloudOff, Copy, GitCompareArrows, KeyRound, LoaderCircle, RotateCw, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { useApp } from '@/lib/client'
import { diffLines, pageLines, type DiffLine } from '@/lib/page-text'
import type { SaveState } from '@/lib/save-queue'
import { cn } from '@/lib/utils'
import { Field } from '@/components/ui/field'
import { Textarea } from '@/components/ui/textarea'

export type CopyKind = 'text' | 'markdown' | 'json'

/** Puts text on the clipboard; false when the browser refuses (the caller then shows the text itself). */
export async function copyOut(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      const area = document.createElement('textarea')
      area.value = text
      area.setAttribute('readonly', '')
      area.style.cssText = 'position:fixed;top:0;left:0;opacity:0'
      document.body.appendChild(area)
      area.select()
      const done = document.execCommand('copy')
      area.remove()
      return done
    } catch {
      return false
    }
  }
}

/** One notice for every state: a message with its icon on top, what can be done under it. */
function Notice({ kind, role, icon, tone = 'alert', className, children, actions }: { kind: string; role: 'status' | 'alert'; icon: React.ReactNode; tone?: 'alert' | 'calm'; className?: string; children: React.ReactNode; actions: React.ReactNode }) {
  return (
    <div role={role} data-save-status={kind} data-draft-offer={kind === 'offer' ? '' : undefined} className={cn('flex flex-col gap-2 rounded-lg border bg-card px-3 py-2.5 text-sm text-ink', tone === 'alert' ? 'border-destructive/40' : 'border-border', className)}>
      <div className="flex items-start gap-2.5"><span className="mt-0.5 flex-none">{icon}</span><div className="min-w-0 flex-1">{children}</div></div>
      <div className="flex flex-wrap items-center gap-1.5 ps-[26px]">{actions}</div>
    </div>
  )
}

interface StatusProps {
  state: SaveState
  onRetry: () => void
  onSignIn: () => void
  /** Gives the text in the requested form. */
  textFor: (kind: CopyKind) => Promise<string>
  /** Shown in the same place: the conflict choice. */
  children?: React.ReactNode
}

/** The save status, sticky at the foot of the page while there is something to say. */
export function SaveStatus({ state, onRetry, onSignIn, textFor, children }: StatusProps) {
  const { t } = useApp()
  const [showSaving, setShowSaving] = useState(false)
  const [showSaved, setShowSaved] = useState(false)
  const [copied, setCopied] = useState<CopyKind | null>(null)
  const [shown, setShown] = useState<string | null>(null)
  // "Saving…" only when it takes a moment, "Saved" only for a moment: a fast save is no news.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- follows the queue's state with a delay
    setShowSaving(false)
    setShowSaved(false)
    if (state.kind === 'saving') { const id = setTimeout(() => setShowSaving(true), 600); return () => clearTimeout(id) }
    if (state.kind === 'saved') { setShowSaved(true); const id = setTimeout(() => setShowSaved(false), 2200); return () => clearTimeout(id) }
  }, [state])
  const textBox = state.kind === 'retrying' || state.kind === 'stalled' || state.kind === 'rejected' ? shown : null

  const copy = async (kind: CopyKind) => {
    const text = await textFor(kind)
    if (await copyOut(text)) { setCopied(kind); setTimeout(() => setCopied(null), 2500); setShown(null) }
    else setShown(text)
  }
  const copyButtons = (
    <span className="flex flex-wrap items-center gap-1.5">
      <Button variant="secondary" size="xs" leading={Copy} onClick={() => void copy('text')}>{copied === 'text' ? t('Copied') : t('Copy text')}</Button>
      <Button variant="secondary" size="xs" onClick={() => void copy('markdown')}>{copied === 'markdown' ? t('Copied') : t('Markdown')}</Button>
      <Button variant="secondary" size="xs" onClick={() => void copy('json')}>{copied === 'json' ? t('Copied') : 'JSON'}</Button>
    </span>
  )
  const retry = <Button variant="secondary" size="xs" leading={RotateCw} onClick={onRetry}>{t('Retry now')}</Button>

  let line: React.ReactNode = null
  if (state.kind === 'saving' && showSaving) line = <span className="flex items-center gap-2 text-ink-soft"><LoaderCircle size={14} className="animate-spin" aria-hidden />{t('Saving…')}</span>
  else if (state.kind === 'saved' && showSaved) line = <span className="flex items-center gap-2 text-ink-faint"><Check size={14} aria-hidden />{t('Saved')}</span>
  let box: React.ReactNode = null
  if (state.kind === 'retrying') {
    box = <Notice kind="retrying" role="status" tone="calm" icon={<CloudOff size={16} className="text-ink-soft" aria-hidden />} actions={retry}>{t('Not saved yet, retrying…')}</Notice>
  } else if (state.kind === 'stalled') {
    box = <Notice kind="stalled" role="alert" icon={<TriangleAlert size={16} className="text-destructive" aria-hidden />} actions={<>{retry}{copyButtons}</>}>{t("Couldn't save. The text is kept on this device and the app keeps trying. Copy it to be safe.")}</Notice>
  } else if (state.kind === 'auth') {
    box = <Notice kind="auth" role="alert" icon={<KeyRound size={16} className="text-destructive" aria-hidden />} actions={<><Button variant="primary" size="xs" onClick={onSignIn}>{t('Sign in again')}</Button>{retry}</>}>{t('Your session has ended. Sign in again in a new tab: your text is kept here and is saved as soon as you are back.')}</Notice>
  } else if (state.kind === 'rejected') {
    const why = state.status === 403 ? t('You can no longer edit this page.') : state.status === 404 ? t('This page was deleted.') : state.status === 413 ? t('This page is too large to save.') : t('The server did not accept this text.')
    box = <Notice kind="rejected" role="alert" icon={<TriangleAlert size={16} className="text-destructive" aria-hidden />} actions={<>{state.status !== 404 && retry}{copyButtons}</>}>{why} {t('Your text is kept here: copy it.')}</Notice>
  }
  return (
    <div data-save-region="" className="pointer-events-none sticky bottom-3 z-10 mx-3 mt-3 flex flex-col items-start gap-2 @lg/pages:mx-[54px] [&>*]:pointer-events-auto">
      {/* One polite live region for the quiet states, always in the page, so a screen reader hears the changes. */}
      <div aria-live="polite" role="status" data-save-line="" className="min-h-0 rounded-full bg-paper/90 px-3 text-xs empty:hidden">{line}</div>
      {box && <div className="w-full">{box}</div>}
      {children && <div className="w-full">{children}</div>}
      {textBox !== null && (
        <Field label={t('Your browser did not allow copying. Select the text and copy it.')} className="w-full">
          <Textarea readOnly autoFocus value={textBox} onFocus={(e) => e.currentTarget.select()} className="h-32 font-mono text-xs" />
        </Field>
      )}
    </div>
  )
}

interface OfferProps {
  at: number | undefined
  /** The page was changed on the server since the draft was typed. */
  newer: boolean
  onRestore: () => void
  onDiscard: () => void
  onCompare: () => void
}

/** Text that never reached the server was found on this device: restore it or throw it away, never silently either. */
export function DraftOffer({ at, newer, onRestore, onDiscard, onCompare }: OfferProps) {
  const { t, lang } = useApp()
  const when = at ? new Date(at).toLocaleString(lang, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : t('earlier')
  return (
    <Notice kind="offer" role="alert" tone="calm" className="mx-3 mt-3 @lg/pages:mx-[54px]" icon={<RotateCw size={16} className="text-ink-soft" aria-hidden />} actions={<>
      <Button variant="primary" size="xs" className="h-auto min-h-7 max-w-full whitespace-normal py-1 text-start" onClick={onRestore}>{t('Restore unsaved text from {time}').replace('{time}', when)}</Button>
      <Button variant="secondary" size="xs" onClick={onCompare}>{t('Compare')}</Button>
      <Button variant="secondary" size="xs" onClick={onDiscard}>{t('Discard')}</Button>
    </>}>
      {t('Unsaved text was found on this device.')}
      {newer && <> {t('The page was changed since then.')}</>}
    </Notice>
  )
}

interface ConflictProps {
  busy: boolean
  failed: boolean
  onKeepMine: () => void
  onUseTheirs: () => void
  onCompare: () => void
}

/** The page changed somewhere else while this copy had unsaved text: both versions are kept, whichever is chosen. */
export function ConflictPanel({ busy, failed, onKeepMine, onUseTheirs, onCompare }: ConflictProps) {
  const { t } = useApp()
  return (
    <Notice kind="conflict" role="alert" icon={<TriangleAlert size={16} className="text-destructive" aria-hidden />} actions={<>
      <Button variant="primary" size="xs" disabled={busy} onClick={onKeepMine}>{t('Keep mine')}</Button>
      <Button variant="secondary" size="xs" disabled={busy} onClick={onUseTheirs}>{t('Use theirs, keep mine as a copy')}</Button>
      <Button variant="secondary" size="xs" leading={GitCompareArrows} onClick={onCompare}>{t('Compare')}</Button>
    </>}>
      <p className="font-medium">{t('This page was changed elsewhere')}</p>
      <p className="text-ink-soft">{t('Another window or another person saved a different text. Nothing is lost whichever you choose: the other version stays in the change history.')}</p>
      {failed && <p className="mt-1 text-destructive">{t('Could not make the copy, so nothing was changed. Try again.')}</p>}
    </Notice>
  )
}

/** Two versions of a page side by side: lines only in mine, lines only in theirs. */
export function CompareDialog({ open, onOpenChange, mine, theirs, mineLabel, theirsLabel }: { open: boolean; onOpenChange: (o: boolean) => void; mine: { title: string; content: unknown }; theirs: { title: string; content: unknown } | null; mineLabel: string; theirsLabel: string }) {
  const { t } = useApp()
  const rows = useMemo<DiffLine[]>(() => (theirs && open ? diffLines([mine.title, ...pageLines(mine.content)], [theirs.title, ...pageLines(theirs.content)]) : []), [theirs, mine, open])
  const same = !!theirs && rows.every((r) => r.kind === 'same')
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] gap-3 sm:max-w-3xl" onCloseAutoFocus={(e) => e.preventDefault()}>
        <DialogTitle className="text-base">{t('Compare the two versions')}</DialogTitle>
        <DialogDescription className="text-xs text-ink-soft">{t('Lines only in {mine} are marked left, lines only in {theirs} right.').replace('{mine}', mineLabel).replace('{theirs}', theirsLabel)}</DialogDescription>
        {!theirs
          ? <p className="text-sm text-ink-soft">{t('Loading the other version…')}</p>
          : same
            ? <p className="text-sm text-ink-soft">{t('The two texts are the same.')}</p>
            : (
              <div data-compare="" className="max-h-[60dvh] overflow-auto rounded-md border border-border text-sm">
                <div className="grid grid-cols-2 border-b border-border bg-muted/50 text-xs font-medium text-ink-soft"><span className="px-2 py-1">{mineLabel}</span><span className="border-s border-border px-2 py-1">{theirsLabel}</span></div>
                {rows.map((r, i) => (
                  <div key={i} className="grid grid-cols-2">
                    <span className={cn('whitespace-pre-wrap break-words px-2 py-0.5', r.kind === 'mine' && 'bg-[#edf3ea] text-[#3d683a]', r.kind === 'theirs' && 'text-transparent select-none')} aria-hidden={r.kind === 'theirs'}>{r.kind === 'theirs' ? ' ' : r.text || ' '}</span>
                    <span className={cn('whitespace-pre-wrap break-words border-s border-border px-2 py-0.5', r.kind === 'theirs' && 'bg-[#f8eedc] text-[#8a5412]', r.kind === 'mine' && 'text-transparent select-none')} aria-hidden={r.kind === 'mine'}>{r.kind === 'mine' ? ' ' : r.text || ' '}</span>
                  </div>
                ))}
              </div>
            )}
      </DialogContent>
    </Dialog>
  )
}
