// The print window, as the checks drive it. Its preview is a drawing of the file (components/print/print-preview.tsx), so where
// the page, the chart and the key stand is read from the plan it was drawn from (data-geometry, in the page's own units).
import { sleep } from './lib.mjs'

export const dialog = (page) => page.getByRole('dialog').first()
export async function choose(page, label, option) { await dialog(page).getByRole('combobox', { name: label, exact: true }).click(); await page.getByRole('option', { name: option, exact: true }).click(); await sleep(450) }
/** One of a row of segments: how to save, the turn of the paper, a size. */
export async function segment(page, group, name) { await dialog(page).getByRole('radiogroup', { name: group, exact: true }).getByRole('radio', { name, exact: true }).click(); await sleep(400) }
export const mode = (page, name) => segment(page, 'How to save', name)
/** The drawing for the settings now chosen is on the screen. */
export async function drawn(page) { await sleep(300); await page.locator('[data-print=preview][data-preview=ready]').waitFor({ timeout: 90_000 }) }
export const state = (page) => page.evaluate(() => {
  const g = JSON.parse(document.querySelector('[data-print=preview]').dataset.geometry)
  const box = (a) => a && { l: a[0], t: a[1], r: a[2], b: a[3] }
  return { page: { l: 0, t: 0, r: g.page[0], b: g.page[1] }, chart: box(g.chart), box: box(g.key), markers: g.markers, text: g.words, cardsUnderKey: g.cardsUnderKey, title: g.title, background: g.background }
})
/** A pixel of the drawing itself, as [r, g, b, a]. */
export const pixel = (page, x, y) => page.evaluate(async ([px, py]) => {
  const img = document.querySelector('[data-print=drawing]')
  await img.decode()
  const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight
  const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0)
  return [...ctx.getImageData(px, py, 1, 1).data]
}, [x, y])
