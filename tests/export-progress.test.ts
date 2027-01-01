// What an export says while it works: the state machine, the yield between pieces of drawing, the worker and its fallback,
// and a server file read as it comes. The screens themselves: tests/ui/export-progress.mjs.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { localBlobUrl } from '../lib/util/download'
import { pictureCanBeMade } from '../lib/export/chart'
import { fetchFile, nameFrom, Refused } from '../lib/export/download'
import { pacer } from '../lib/export/pace'
import { COUNT_MS, createExportStore, ExportCancelled, exportReducer, type ExportResult, type ExportRun, type ExportState } from '../lib/export/progress'
import { render } from '../lib/export/render'
import type { RenderJob } from '../lib/export/render-jobs'
import { layoutFamily } from '../lib/graph/layout'
import { planOneSheet } from '../lib/graph/print-plan'

afterEach(() => { vi.unstubAllGlobals() })

it('only accepts local blob URLs and revokes rejected handles', () => {
  const origin = 'http://localhost:3813'
  const valid = `blob:${origin}/96526a39-9a16-452b-a192-d97295153700`
  const createObjectURL = vi.fn().mockReturnValueOnce(valid)
  const revokeObjectURL = vi.fn()
  vi.stubGlobal('window', { location: { origin } })
  vi.stubGlobal('URL', { createObjectURL, revokeObjectURL })
  const blob = new Blob(['sample'])
  expect(localBlobUrl(blob)).toBe(valid)
  expect(revokeObjectURL).not.toHaveBeenCalled()
  for (const url of [valid.replace('3813', '38130'), valid + '<html>', 'data:text/html,hello']) {
    createObjectURL.mockReturnValueOnce(url)
    expect(() => localBlobUrl(blob)).toThrow('Invalid local blob URL')
    expect(revokeObjectURL).toHaveBeenLastCalledWith(url)
  }
})


const first = { label: 'Preparing' }
const running = (run = 1, cancellable = true): ExportState => exportReducer({ status: 'idle' }, { type: 'start', run, key: 'file', at: 5, step: first, cancellable })

describe('the states of an export', () => {
  it('starts, moves through its steps and ends with the file', () => {
    let s = running()
    expect(s).toMatchObject({ status: 'running', key: 'file', startedAt: 5, step: first })
    s = exportReducer(s, { type: 'step', run: 1, step: { label: 'Drawing', done: 600, total: 1000 } })
    expect(s).toMatchObject({ step: { done: 600, total: 1000 } })
    s = exportReducer(s, { type: 'done', run: 1, result: { name: 'a.pdf', bytes: 3 } })
    expect(s).toEqual({ status: 'done', key: 'file', result: { name: 'a.pdf', bytes: 3 } })
  })
  it('a second start while one runs changes nothing, and a running export cannot be reset away', () => {
    const s = running()
    expect(exportReducer(s, { type: 'start', run: 2, key: 'other', at: 9, step: first, cancellable: true })).toBe(s)
    expect(exportReducer(s, { type: 'reset' })).toBe(s)
  })
  it('drops what an older run still says, and anything after the end', () => {
    const s = running(2)
    expect(exportReducer(s, { type: 'done', run: 1, result: {} })).toBe(s)
    expect(exportReducer(s, { type: 'fail', run: 1, reason: 'x' })).toBe(s)
    const over = exportReducer(s, { type: 'cancel' })
    expect(over).toEqual({ status: 'cancelled', key: 'file' })
    expect(exportReducer(over, { type: 'done', run: 2, result: {} })).toBe(over)
  })
  it('a step that cannot be stopped is not', () => {
    const s = running(1, false)
    expect(exportReducer(s, { type: 'cancel' })).toBe(s)
    expect(exportReducer(s, { type: 'fail', run: 1, reason: 'disk full' })).toEqual({ status: 'failed', key: 'file', reason: 'disk full' })
  })
})

/** A task that waits to be told how to end. */
function held() {
  let end!: (r: ExportResult) => void, fail!: (e: Error) => void, run!: ExportRun
  const task = vi.fn((r: ExportRun) => { run = r; return new Promise<ExportResult>((resolve, reject) => { end = resolve; fail = reject }) })
  return { task, end: (r: ExportResult) => end(r), fail: (e: Error) => fail(e), run: () => run }
}

describe('the store a window holds', () => {
  it('refuses a second press while one runs', async () => {
    const store = createExportStore(), one = held(), two = held()
    const done = store.run(one.task, { key: 'file', first })
    expect(await store.run(two.task, { key: 'picture', first })).toBe(false)
    expect(two.task).not.toHaveBeenCalled()
    one.end({ name: 'a.pdf' })
    expect(await done).toBe(true)
    expect(store.get()).toMatchObject({ status: 'done', result: { name: 'a.pdf' } })
  })
  it('gives the reason as the window words it, and tries the same thing again', async () => {
    const store = createExportStore()
    let tries = 0
    await store.run(async () => { if (!tries++) throw new Error('507'); return { name: 'b.ged' } }, { key: 'gedcom', first, reason: (e) => `server: ${(e as Error).message}` })
    expect(store.get()).toEqual({ status: 'failed', key: 'gedcom', reason: 'server: 507' })
    await store.retry()
    expect(store.get()).toMatchObject({ status: 'done', key: 'gedcom' })
  })
  it('Cancel aborts the signal, and the late end of the task is not shown', async () => {
    const store = createExportStore(), one = held()
    const done = store.run(one.task, { key: 'file', first })
    store.cancel()
    expect(one.run().signal.aborted).toBe(true)
    one.fail(new ExportCancelled())
    await done
    expect(store.get()).toEqual({ status: 'cancelled', key: 'file' })
  })
  it('passes a count on at most ten times a second, but every new step and the last count at once', () => {
    let now = 1000
    const store = createExportStore(() => now), one = held(), labels: string[] = []
    void store.run(one.task, { key: 'file', first })
    store.subscribe(() => { const s = store.get(); if (s.status === 'running') labels.push(`${s.step.label} ${s.step.done ?? ''}`) })
    const { step } = one.run()
    for (let done = 1; done <= 100; done++) { now += 10; step({ label: 'Drawing', done, total: 100 }) }
    step({ label: 'Compressing' })
    expect(labels[0]).toBe('Drawing 1')
    expect(labels.length).toBeLessThan(100 * 10 / COUNT_MS + 4)
    expect(labels.slice(-2)).toEqual(['Drawing 100', 'Compressing '])
  })
})

describe('the pause between pieces of drawing', () => {
  it('throws once the run is cancelled', async () => {
    const gone = new AbortController(), pace = pacer(gone.signal)
    await pace()
    gone.abort()
    await expect(pace()).rejects.toBeInstanceOf(ExportCancelled)
  })
})

it('a picture past what any browser makes is refused before it is drawn', () => {
  expect(pictureCanBeMade(3000, 1500, 3)).toBe(true)
  expect(pictureCanBeMade(60_000, 900, 3)).toBe(true)
  expect(pictureCanBeMade(88_000, 1500, 3)).toBe(false)
  expect(pictureCanBeMade(30_000, 30_000, 3)).toBe(false)
})

/** A server answer whose body comes in the pieces given. */
const answer = (pieces: string[], headers: Record<string, string>, status = 200) =>
  new Response(new ReadableStream({ start(c) { for (const p of pieces) c.enqueue(new TextEncoder().encode(p)); c.close() } }), { status, headers })
const signal = new AbortController().signal

describe('a file the server makes, read as it comes', () => {
  it('counts the bytes against the size the server said, and takes the server\'s name', async () => {
    vi.stubGlobal('fetch', async () => answer(['abc', 'defg'], { 'X-Export-Size': '7', 'Content-Disposition': 'attachment; filename="family-7.0.ged"' }))
    const seen: [number, number | undefined][] = []
    const file = await fetchFile('/x', { signal, onBytes: (done, total) => seen.push([done, total]) })
    expect(seen).toEqual([[0, 7], [3, 7], [7, 7]])
    expect([file.name, file.blob.size]).toEqual(['family-7.0.ged', 7])
  })
  it('claims no total the server did not give', async () => {
    vi.stubGlobal('fetch', async () => answer(['abc'], { 'Content-Length': '3' }))
    const totals: (number | undefined)[] = []
    await fetchFile('/x', { signal, onBytes: (_, total) => totals.push(total) })
    expect(totals).toEqual([undefined, undefined])
  })
  it('a stream that ends short of an exact size is a lost line, and one short of "about" is not', async () => {
    vi.stubGlobal('fetch', async () => answer(['abc'], { 'X-Export-Size': '7' }))
    await expect(fetchFile('/x', { signal, onBytes: () => {} })).rejects.toThrow(TypeError)
    vi.stubGlobal('fetch', async () => answer(['abc'], { 'X-Export-Size': '7', 'X-Export-About': '1' }))
    expect((await fetchFile('/x', { signal, onBytes: () => {} })).blob.size).toBe(3)
  })
  it('gives the server\'s own reason for a refusal', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ error: 'A copy is already being made. Please wait' }, { status: 409 }))
    await expect(fetchFile('/x', { signal, onBytes: () => {} })).rejects.toEqual(new Refused('A copy is already being made. Please wait', 409))
  })
  it('reads the names both ways a server writes them', () => {
    expect(nameFrom(`attachment; filename*=UTF-8''${encodeURIComponent('Семья.html')}`, 'x')).toBe('Семья.html')
    expect(nameFrom(null, 'x')).toBe('x')
  })
})

describe('drawing in a worker, or on the page', () => {
  const job = (): RenderJob => {
    const persons = [{ id: 'a', sex: 'F', hidden: true }] as never[]
    const layout = layoutFamily({ persons, parentChild: [], unions: [] }, { print: true })
    return { kind: 'pdf', portraits: new Map(), sheetLabels: [''], input: { layout, persons, plan: planOneSheet(layout, 'A4'), title: 'Family', hiddenLabel: 'Hidden' } }
  }
  const fonts = () => vi.stubGlobal('fetch', async (url: string) => new Response(await readFile(join(process.cwd(), 'public', url))))

  class Fake {
    static made: Fake[] = []
    onmessage: ((e: { data: unknown }) => void) | null = null
    onerror: ((e: { preventDefault: () => void }) => void) | null = null
    posted: unknown[] = []
    terminated = false
    constructor() { Fake.made.push(this) }
    postMessage(m: unknown) { this.posted.push(m) }
    terminate() { this.terminated = true }
    say(data: unknown) { this.onmessage?.({ data }) }
  }
  const worker = async () => { Fake.made = []; vi.stubGlobal('Worker', Fake) }

  it('sends the job once the worker is there, passes its steps on and ends it', async () => {
    await worker()
    const steps: unknown[] = [], made = job()
    const result = render(made, (...step) => steps.push(step), signal)
    const [w] = Fake.made
    expect(w.posted).toEqual([])
    w.say({ type: 'ready', picture: true })
    expect(w.posted).toEqual([made])
    w.say({ type: 'phase', phase: 'draw', done: 1, total: 2 })
    w.say({ type: 'done', result: { blob: new Blob(['pdf']) } })
    expect((await result).blob.size).toBe(3)
    expect(steps).toEqual([['draw', 1, 2]])
    expect(w.terminated).toBe(true)
  })
  it('a worker whose code does not come: the page draws it', async () => {
    await worker()
    fonts()
    const phases: string[] = []
    const result = render(job(), (phase) => phases.push(phase), signal)
    Fake.made[0].onerror?.({ preventDefault: () => {} })
    expect((await result).blob.type).toBe('application/pdf')
    expect(phases).toContain('compress')
  })
  it('a worker that dies with the job says the browser ran out of room, and draws nothing on the page', async () => {
    await worker()
    const result = render(job(), () => {}, signal)
    Fake.made[0].say({ type: 'ready', picture: true })
    Fake.made[0].onerror?.({ preventDefault: () => {} })
    await expect(result).rejects.toThrow('out-of-room')
  })
  it('Cancel ends the worker', async () => {
    await worker()
    const gone = new AbortController()
    const result = render(job(), () => {}, gone.signal)
    Fake.made[0].say({ type: 'ready', picture: true })
    gone.abort()
    await expect(result).rejects.toBeInstanceOf(ExportCancelled)
    expect(Fake.made[0].terminated).toBe(true)
  })
})
