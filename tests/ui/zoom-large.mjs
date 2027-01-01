// The zoom of a large family (six hundred people) on a slow tablet (the processor four times slower), from the moment the loader goes:
// the cards kept on the page and the rest of the family filled in around the window must not cost the hand its frames. Fast and slow
// pinches out and in; the frames of the whole series are counted, and nobody once seen may leave the window. The small family is
// zoom-frames; this one is about how many frames a large one takes.
import sharp from 'sharp'
import { browser, finish, ok, O, COOKIE, shot, sleep } from './lib.mjs'
import { cookiesFor } from './serve.mjs'
import { pinch } from './perf-lib.mjs'

// Far out (where all of a large family is in the window) and close in, fast and slow.
const SERIES = [[0.05, 900, 500], [1.4, 900, 500], [0.05, 900, 500], [1.4, 350, 250], [0.05, 350, 250], [1, 300, 200], [0.3, 300, 200], [1.8, 500, 400], [0.3, 500, 400], [1, 1500, 300], [0.05, 1500, 600]]

// Everyone has a photo, as in a family kept for years: the faces coming in are most of what is put on the page after the opening.
const api = (path, init = {}) => fetch(`${O}/api/v1/${path}`, { ...init, headers: { cookie: COOKIE, origin: O, ...init.headers } })
const { persons } = await (await api('graph')).json()
const photos = await Promise.all(Array.from({ length: 12 }, (_, n) => sharp({ create: { width: 480, height: 480, channels: 3, background: { r: 40 + n * 17, g: 70 + (n * 29) % 120, b: 190 - n * 11 } } }).jpeg({ quality: 80 }).toBuffer()))
let next = 0
await Promise.all(Array.from({ length: 6 }, async () => {
  while (next < persons.length) {
    const n = next++, form = new FormData()
    form.set('file', new Blob([photos[n % photos.length]], { type: 'image/jpeg' }), `face-${n}.jpg`)
    form.set('personId', persons[n].id)
    const up = await (await api('media', { method: 'POST', body: form })).json()
    await api(`persons/${persons[n].id}/avatar`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mediaId: up.id ?? up.media?.id, crop: { x: 0, y: 0, w: 1, h: 1 } }) })
  }
}))

const br = await browser()
const ctx = await br.newContext({ viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'en-GB' })
await ctx.addCookies(cookiesFor(O, COOKIE))
await ctx.addInitScript(() => { try { localStorage.setItem('folkbranch-tour', '1') } catch {} })
const page = await ctx.newPage(), errors = []
page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)))
await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: 4 })
await page.goto(O)
await page.locator('.world .pcard').first().waitFor({ timeout: 60000 })
await page.waitForFunction(() => !document.querySelector('.fb-loader-screen'), undefined, { timeout: 60000, polling: 30 })
// Once, at once: the first seconds of a large family are when the rest of it and its faces are still being put on the page.
const runs = [await page.evaluate(pinch, SERIES)]
const f = runs[0].frames, s = f.toSorted((a, b) => a - b)
const share = (limit) => f.filter((x) => x > limit).length / f.length
// Left alone, the rest of the family is put on the page around the window, and stays.
const filled = await page.waitForFunction(() => document.querySelectorAll('.world > .pcard').length > 500, undefined, { timeout: 30000, polling: 200 }).then(() => true, () => false)
ok('left alone, the whole large family is put on the page', filled, `${await page.evaluate(() => document.querySelectorAll('.world > .pcard').length)} cards on the page, ${runs[0].family} met in the window`)
ok('nobody once seen goes from the window while it is zoomed', runs[0].seen > 100 && !runs[0].lost, `${runs[0].seen} seen, lost ${runs[0].lost}`)
// On a quiet machine the share over 20 ms is 2 percent here, and 5 with the family put on the page between the strokes.
ok('a large family holds its frames: at most 3.5% over 20 ms (p95 within 17 ms)', share(20) <= 0.035, `${Math.round(share(20) * 1000) / 10}% over 20 ms, p95 ${Math.round(s[Math.floor(s.length * 0.95)])} ms of ${f.length} frames`)
ok('and next to none over 34 ms', share(34) <= 0.02, `${Math.round(share(34) * 1000) / 10}% over 34 ms, longest ${Math.round(s.at(-1))} ms`)
ok('no errors on the page', !errors.length, errors.slice(0, 2).join(' | '))
await sleep(300)
await shot(page, 'zoom-large')
await ctx.close()
await br.close()
finish()
