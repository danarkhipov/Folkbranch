// The chart's lines in the real app: the demo family and a large archive draw every line and dot, with the widths of the
// default line style (lib/graph/edge-paths.ts), no broken path and no error in the console. Screenshots of the whole chart
// and of a close look go to the pull request.
import { browser, finish, ok, open, O, COOKIE, shot, sleep } from './lib.mjs'

const graph = await fetch(`${O}/api/v1/graph`, { headers: { cookie: COOKIE } }).then((r) => r.json())
const name = graph.persons.length > 150 ? `${graph.persons.length}` : 'demo'
const br = await browser()
const { page, ctx, errors } = await open(br, { width: 1440, height: 900 })
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)) })
await page.goto(O + '/')
await page.locator('.pcard').first().waitFor({ timeout: 60000 })
await sleep(1500)
const lines = await page.evaluate(() => {
  const paths = [...document.querySelectorAll('svg.links path.line')]
  const unions = [...document.querySelectorAll('svg.links path.union')]
  const dots = [...document.querySelectorAll('.dot-group circle.dot')]
  const bad = [...paths, ...unions].map((p) => p.getAttribute('d') ?? '').filter((d) => !d || /NaN|undefined|Infinity/.test(d))
  const width = (el) => el && parseFloat(getComputedStyle(el).strokeWidth)
  return { lines: paths.length, unions: unions.length, dots: dots.map((dot) => dot.closest('[data-union]').dataset.union), bad: bad.length, ln: Number(getComputedStyle(document.querySelector('svg.links')).getPropertyValue('--ln')) || 1, lineWidth: width(paths[0]), unionWidth: width(unions[0]), dotR: dots[0] && +dots[0].getAttribute('r'), halo: width(document.querySelector('svg.links path.line-halo')) }
})
console.log(JSON.stringify(lines))
ok(`lines are drawn: ${name}`, lines.lines > 10 && lines.unions > 3, `${lines.lines} lines, ${lines.unions} unions`)
ok(`every line has a whole path: ${name}`, lines.bad === 0, `${lines.bad} broken`)
const children = new Map()
for (const { parentId, childId } of graph.parentChild) {
  if (!children.has(parentId)) children.set(parentId, new Set())
  children.get(parentId).add(childId)
}
const parents = new Set(graph.unions.filter(({ aId, bId }) => [...(children.get(aId) ?? [])].some((id) => children.get(bId)?.has(id))).map((u) => u.id))
ok(`only couples with a shared child have a dot: ${name}`, lines.dots.length > 0 && lines.dots.every((id) => parents.has(id)), `${lines.dots.length} dots`)
// The single union keeps its extra pixel in chart coordinates.
ok(`the default style's widths: ${name}`, Math.abs(lines.lineWidth - 1.5 * lines.ln) < 0.001 && Math.abs(lines.unionWidth - lines.lineWidth - 1) < 0.001 && lines.dotR === 5 && Math.abs(lines.halo - lines.lineWidth - 4.5) < 0.001, JSON.stringify(lines))
await shot(page, `chart-lines-${name}-close`)
// The whole chart: "Show everyone" is the 0 key.
await page.locator('.world').click({ position: { x: 5, y: 5 }, force: true }).catch(() => {})
await page.keyboard.press('Escape')
await page.keyboard.press('0')
await sleep(1200)
await shot(page, `chart-lines-${name}-all`)
// Measure painted widths on both sides of the caption cutoff, including the portrait's own transform.
for (const [zoom, expected] of [[1, 1.5], [0.6, 1.29], [0.35, 1.065], [0.25, 1], [0.2499, 1], [0.17, 1]]) {
  await page.evaluate((zoom) => {
    const canvas = document.querySelector('.canvas')
    const k = Number(canvas.style.getPropertyValue('--k'))
    canvas.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: innerWidth / 2, clientY: innerHeight / 2, deltaY: -500 * Math.log2(zoom / k) }))
  }, zoom)
  await sleep(650)
  // Off-screen portraits deliberately keep the scale from their last visit.
  // Measure the nearest visible portrait, once its transition has finished.
  const metrics = await page.evaluate(async () => {
    const k = Number(document.querySelector('.canvas').style.getPropertyValue('--k'))
    const css = (selector) => getComputedStyle(document.querySelector(selector))
    const faces = [...document.querySelectorAll('.world .pcard:not(.focus) .ava')]
    const distance = face => {
      const r = face.getBoundingClientRect()
      return Math.hypot(r.x + r.width / 2 - innerWidth / 2, r.y + r.height / 2 - innerHeight / 2)
    }
    const face = faces.map(face => ({ face, d: distance(face) })).sort((a, b) => a.d - b.d)[0].face
    await Promise.allSettled(face.getAnimations().map(animation => animation.finished))
    const rect = face.getBoundingClientRect()
    if (rect.right <= 0 || rect.left >= innerWidth || rect.bottom <= 0 || rect.top >= innerHeight) throw new Error('No portrait in view')
    const spread = parseFloat(getComputedStyle(face).boxShadow.match(/0px 0px 0px ([.\d]+)px/)?.[1])
    return { k, line: parseFloat(css('svg.links .line').strokeWidth) * k, union: parseFloat(css('svg.links .union').strokeWidth) * k,
      dot: parseFloat(css('.dot-group .dot').r) * k, ring: spread * face.getBoundingClientRect().width / face.offsetWidth }
  })
  const { k, line, union, dot, ring } = metrics
  ok(`screen weights at ${Number((zoom * 100).toFixed(2))}%`, Math.abs(k - zoom) < 0.0001 && Math.abs(line - expected) < 0.01 &&
    Math.abs(union - line - k) < 0.01 && dot > 0 && dot <= 6.6 * k && Math.abs(ring - 2.5 * Math.max(k, 0.25)) < 0.03, JSON.stringify(metrics))
}
ok(`no script error: ${name}`, errors.length === 0, errors.join(' | '))
await ctx.close()
await br.close()
finish()
