'use client'
// The print or picture window: what to include, how to save it, how it looks, and a preview made by the code that makes
// the file. Its parts: print-scope, print-sheet-settings, print-look-settings, print-preview-job, print-export;
// print-model holds the choices and what they make of the family.
import { ActionButton } from '@/components/ui/action-button'
import { ACTIONS } from '@/components/ui/actions'
import { DIALOG_BAR, Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Notice } from '@/components/ui/notice'
import { useApp } from '@/lib/client'
import { imagePixels } from '@/lib/chart-image'
import type { Family } from '@/lib/kinship'
import type { Graph } from '@/lib/types'
import { PrintPreview } from './print-preview'
import { ExportButton, ExportProgress, useExportStore, useRunning } from '@/components/ui/export-progress'
import { CloseButton } from '@/components/ui/icon-button'
import type { ExportStore } from '@/lib/export/progress'
import { loadRenderJobs, warmRender } from '@/lib/export/render'
import { usePrintModel, usePrintOptions } from './print-model'
import { useBeside } from './print-parts'
import { ScopeSection, usePrintScope } from './print-scope'
import { SheetSettings } from './print-sheet-settings'
import { FileSettings, LookSettings } from './print-look-settings'
import { loadChartExport, usePrintExport } from './print-export'
import { usePrintPreview } from './print-preview-job'

/** The preview waits while a file is made (print-preview.tsx, `paused`). */
function IdlePreview({ store, ...props }: Omit<React.ComponentProps<typeof PrintPreview>, 'paused'> & { store: ExportStore }) {
  return <PrintPreview {...props} paused={useRunning(store) !== null} />
}

/** Only export controls subscribe to changes while a file is being made. */
function PrintControls({ store, reset, close }: { store: ExportStore; reset: () => void; close: () => void }) {
  const { t } = useApp()
  const busy = useRunning(store) !== null
  return <>
    <ActionButton action="restore" size="sm" variant="link" aria-label={t('Reset formatting')} title={t('Reset formatting')} disabled={busy} onClick={reset}>
      <span className="max-sm:hidden">{t('Reset formatting')}</span>
      <span className="sm:hidden">{t('Reset')}</span>
    </ActionButton>
    <CloseButton disabled={busy} onClick={close} />
  </>
}

export function PrintDialog({ graph: shown, whole, family, focusId, onClose }: { graph: Graph; whole: Graph; family: Family; focusId: string | null; onClose: () => void }) {
  const { t, lang } = useApp()
  const store = useExportStore()
  const options = usePrintOptions()
  const { mode, hideLiving, setHideLiving, dpi, fileType } = options
  const scope = usePrintScope({ shown, whole, family, focusId, hideLiving })
  const model = usePrintModel(scope.graph, whole, scope.partName, options)
  const { printed, chartStyle, w, h, counted, customMm, planned, plan, quality } = model
  const made = usePrintExport({ store, options, model, partName: scope.partName })
  const { save, picture } = made
  // The picture's size in pixels, as the browser will make it.
  const pixels = imagePixels(planned.picture?.width ?? w, planned.picture?.height ?? h, dpi / 100)
  // A phone can hand the picture straight to a messenger; elsewhere it is downloaded.
  const canShare = typeof navigator !== 'undefined' && !!navigator.canShare?.({ files: [new File([''], 'x.png', { type: 'image/png' })] })
  const { job, geometry } = usePrintPreview({ options, model, partName: scope.partName, made })

  const beside = useBeside()
  const tooLarge = !printed.persons.length
  return (
    <Dialog open onOpenChange={(o) => !o && store.get().status !== 'running' && onClose()}>
      <DialogContent showCloseButton={false} aria-describedby={undefined} data-print="dialog" size="screen" flush className="flex h-[calc(var(--app-h)-1rem)] max-h-[calc(var(--app-h)-1rem)] flex-col">
        <div className={DIALOG_BAR}>
          <DialogTitle className="min-w-0 flex-1">{t('Print or picture')}</DialogTitle>
          <PrintControls store={store} reset={options.resetFormat} close={onClose} />
        </div>
        <div className={beside ? 'flex min-h-0 flex-1 flex-row' : 'flex min-h-0 flex-1 flex-col'}>
          <IdlePreview store={store}
            job={job} geometry={geometry} label={t('How the chart fits on paper')}
            words={{ drawing: t('Drawing the preview…'), failed: t('This did not load. Check the connection.'), zoomIn: t('Zoom in_near'), zoomOut: t('Zoom out_far'), whole: t('Show it whole') }}
            // Under each other the preview takes the drawing's own shape, up to a share of the screen: the settings get the rest.
            className={beside ? 'm-2 min-w-0 flex-1' : 'm-2 mb-0 w-[calc(100%-1rem)] max-h-[38dvh] min-h-44 flex-none sm:max-h-[46dvh]'} fitHeight={!beside}
          />
          <div className={beside ? 'flex w-[300px] min-h-0 flex-none flex-col border-l border-border min-[900px]:w-[348px]' : 'flex min-h-0 flex-1 flex-col'}>
            <div data-print="settings" className={beside ? 'flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overflow-x-hidden overscroll-contain px-3 py-3 text-sm' : 'grid min-h-0 flex-1 grid-cols-1 content-start gap-x-5 gap-y-4 overflow-y-auto overflow-x-hidden overscroll-contain px-3 py-3 text-sm sm:grid-cols-2'}>
              <div className="flex min-w-0 flex-col gap-4"><ScopeSection scope={scope} counted={counted} hideLiving={hideLiving} setHideLiving={setHideLiving} /><SheetSettings options={options} customMm={customMm} /></div>
              <div className="flex min-w-0 flex-col gap-4"><LookSettings options={options} planned={planned} chartStyle={chartStyle} /><FileSettings options={options} /></div>
            </div>
            <div data-print="actions" className="flex max-h-[60%] flex-none flex-col gap-2 overflow-y-auto border-t border-border px-3 py-2 text-sm">
              {mode === 'image' ? (
                <div role="status" className="text-xs leading-snug text-ink-soft">
                  <p>{t('Size')}: <b className="font-medium text-ink">{pixels.w.toLocaleString(lang)} × {pixels.h.toLocaleString(lang)} {t('px')}</b></p>
                  {pixels.lowered && <p className="text-rust">{scope.part === 'tree' ? t('The family is large, so the picture is smaller. Take one branch above, under “What to include”.') : t('The branch is large, so the picture is smaller. For larger names take a smaller branch, or save a PDF.')}</p>}
                </div>
              ) : (
                <div role="status" className="text-xs leading-snug text-ink-soft">
                  <p>{t('Names on paper')}: <b className="font-medium text-ink">{plan.namePt.toFixed(1)} {t('pt')}</b>{mode === 'sheets' && <> · {t('Sheets')}: <b className="font-medium text-ink">{plan.sheets.length}</b></>}</p>
                  {quality === 'tiny' && <Notice size="inherit">{t('Too small to read. Take larger paper or print one branch.')}</Notice>}
                  {quality === 'small' && <p className="text-rust">{t('Rather small, but readable up close.')}</p>}
                  {plan.cutsCard && <Notice size="inherit">{t('At this size some cards are cut between sheets. Choose another size.')}</Notice>}
                </div>
              )}
              {mode === 'image' ? (
                <div className="flex gap-2">
                  <ExportButton store={store} id="picture" variant="primary" className="flex-1" disabled={tooLarge} busy={t('Preparing…')} leading={ACTIONS.download.icon} onClick={() => void picture(false)}>{t('Download the picture')}</ExportButton>
                  {canShare && <ExportButton store={store} id="share" variant="secondary" disabled={tooLarge} busy={t('Preparing…')} leading={ACTIONS.share.icon} onClick={() => void picture(true)}>{t('Send')}</ExportButton>}
                </div>
              ) : (
                <ExportButton store={store} id="file" variant="primary" disabled={tooLarge} busy={t('Preparing…')} leading={ACTIONS.download.icon} onClick={() => void save()}>{mode === 'one' && fileType === 'svg' ? t('Download SVG') : t('Download PDF')}</ExportButton>
              )}
              <ExportProgress store={store} t={t} lang={lang} />
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

PrintDialog.prepare = () => Promise.all([loadChartExport(), loadRenderJobs()])
/** What the preview is drawn with (lazy.tsx): asked for with the window itself, so a press does not wait for it. */
PrintDialog.look = () => Promise.all([loadChartExport(), warmRender()])
