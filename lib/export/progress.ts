// What a long export is doing, as one small state machine: idle, running (a named step, with a count when one is known),
// done, failed or cancelled. No React here: components/ui/export-progress.tsx draws it, and only what subscribes is redrawn,
// so a count that changes many times a second never redraws the dialog around it.

export interface ExportStep {
  /** The step in the reader's language. */
  label: string
  /** How far it is, only when both numbers are real. */
  done?: number
  total?: number
  unit?: 'items' | 'bytes'
  /** The total is close but not exact, and is said so. */
  about?: boolean
}

export interface ExportResult {
  name?: string
  bytes?: number
  /** Said instead of the file's name when there is none to say. */
  note?: string
  /** Something left for the person to do, such as sending a picture that is ready: a share sheet needs their own tap. */
  action?: { label: string; run: () => void | Promise<void> }
}

export type ExportState =
  | { status: 'idle' }
  | { status: 'running'; run: number; key: string; startedAt: number; step: ExportStep; cancellable: boolean }
  | { status: 'done'; key: string; result: ExportResult }
  | { status: 'failed'; key: string; reason: string }
  | { status: 'cancelled'; key: string }

export type ExportEvent =
  | { type: 'start'; run: number; key: string; at: number; step: ExportStep; cancellable: boolean }
  | { type: 'step'; run: number; step: ExportStep; cancellable?: boolean }
  | { type: 'done'; run: number; result: ExportResult }
  | { type: 'fail'; run: number; reason: string }
  | { type: 'cancel' }
  | { type: 'reset' }

export function exportReducer(state: ExportState, event: ExportEvent): ExportState {
  if (event.type === 'start') {
    // A second press while one runs changes nothing.
    if (state.status === 'running') return state
    return { status: 'running', run: event.run, key: event.key, startedAt: event.at, step: event.step, cancellable: event.cancellable }
  }
  if (event.type === 'reset') return state.status === 'running' ? state : { status: 'idle' }
  // Everything else belongs to the run that is on: what a cancelled or older run still says is dropped.
  if (state.status !== 'running') return state
  if (event.type === 'cancel') return state.cancellable ? { status: 'cancelled', key: state.key } : state
  if (event.run !== state.run) return state
  if (event.type === 'step') return { ...state, step: event.step, cancellable: event.cancellable ?? state.cancellable }
  if (event.type === 'done') return { status: 'done', key: state.key, result: event.result }
  return { status: 'failed', key: state.key, reason: event.reason }
}

export class ExportCancelled extends Error {
  constructor() { super('cancelled'); this.name = 'ExportCancelled' }
}

export interface ExportRun {
  signal: AbortSignal
  step: (step: ExportStep, options?: { cancellable?: boolean }) => void
}

export interface ExportOptions {
  /** Which button this is, so only that one says it is working. */
  key: string
  first: ExportStep
  cancellable?: boolean
  /** The reason as the person reads it. */
  reason?: (error: unknown) => string
}

export type ExportTask = (run: ExportRun) => Promise<ExportResult>

/** A count of one step is passed on this often; a new step, and the last of a count, at once. */
export const COUNT_MS = 100

export function createExportStore(now: () => number = () => Date.now()) {
  let state: ExportState = { status: 'idle' }
  let runs = 0
  let controller: AbortController | null = null
  let last: { task: ExportTask; options: ExportOptions } | null = null
  const listeners = new Set<() => void>()
  const send = (event: ExportEvent) => {
    const next = exportReducer(state, event)
    if (next === state) return
    state = next
    for (const listener of [...listeners]) listener()
  }
  const run = async (task: ExportTask, options: ExportOptions) => {
    if (state.status === 'running') return false
    const id = ++runs
    controller = new AbortController()
    const { signal } = controller
    last = { task, options }
    send({ type: 'start', run: id, key: options.key, at: now(), step: options.first, cancellable: options.cancellable ?? true })
    try {
      let told = 0
      const step: ExportRun['step'] = (next, o) => {
        const was = state.status === 'running' ? state.step : undefined
        const counting = was && was.label === next.label && next.done !== undefined && next.done !== next.total && o?.cancellable === undefined
        if (counting && now() - told < COUNT_MS) return
        told = now()
        send({ type: 'step', run: id, step: next, cancellable: o?.cancellable })
      }
      const result = await task({ signal, step })
      send({ type: 'done', run: id, result })
    } catch (error) {
      if (!signal.aborted && !(error instanceof ExportCancelled)) send({ type: 'fail', run: id, reason: options.reason?.(error) ?? (error as Error).message })
    }
    return true
  }
  return {
    get: () => state,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } },
    run,
    /** Stops the run when its step can be stopped. */
    cancel: () => {
      if (state.status !== 'running' || !state.cancellable) return
      send({ type: 'cancel' })
      controller?.abort()
    },
    /** The window is going: stop whatever can be stopped, silently. */
    dispose: () => { controller?.abort() },
    retry: () => (last ? run(last.task, last.options) : Promise.resolve(false)),
    reset: () => send({ type: 'reset' }),
  }
}

export type ExportStore = ReturnType<typeof createExportStore>
