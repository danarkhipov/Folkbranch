import { defaultBlockSpecs } from '@blocknote/core'
import * as image from 'lucide-react/icons/image'
import * as video from 'lucide-react/icons/video'
import * as audio from 'lucide-react/icons/audio-lines'
import * as file from 'lucide-react/icons/file'

/**
 * The picture, video, audio and file blocks of BlockNote draw their "add" button and their file icon as SVG text of their own
 * (the Remix glyphs), inside the block, outside React. The app has one icon set, so each of those icons is swapped for the
 * Lucide one when the block is drawn, and again if the block draws it anew (the button comes back after an upload fails).
 */
type IconData = { __iconData: { node: [string, Record<string, string>][] } }
const ICONS: Record<string, IconData> = { image: image as never, video: video as never, audio: audio as never, file: file as never }
const NS = 'http://www.w3.org/2000/svg'

function lucideSvg(kind: string) {
  const { node } = (ICONS[kind] ?? ICONS.file).__iconData
  const svg = document.createElementNS(NS, 'svg')
  const attrs: Record<string, string> = { width: '24', height: '24', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', class: `lucide lucide-${kind}`, 'aria-hidden': 'true' }
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v)
  for (const [tag, props] of node) {
    const el = document.createElementNS(NS, tag)
    for (const [k, v] of Object.entries(props)) if (k !== 'key') el.setAttribute(k, v)
    svg.appendChild(el)
  }
  return svg
}

function swap(root: HTMLElement, kind: string) {
  for (const holder of root.querySelectorAll<HTMLElement>('.bn-add-file-button-icon, .bn-file-icon')) {
    if (holder.querySelector('svg.lucide') || !holder.querySelector('svg')) continue
    holder.replaceChildren(lucideSvg(holder.classList.contains('bn-file-icon') ? 'file' : kind))
  }
}

type Render = (...args: unknown[]) => { dom: HTMLElement; destroy?: () => void }

/** The default block specs, the four file blocks drawing Lucide icons. */
export const blockSpecs = (() => {
  const specs: Record<string, unknown> = { ...defaultBlockSpecs }
  for (const kind of ['image', 'video', 'audio', 'file'] as const) {
    const spec = defaultBlockSpecs[kind] as unknown as { implementation: { render: Render } }
    const render: Render = (...args) => {
      const out = spec.implementation.render(...args)
      swap(out.dom, kind)
      const watch = new MutationObserver(() => swap(out.dom, kind))
      watch.observe(out.dom, { childList: true, subtree: true })
      const destroy = out.destroy
      return { ...out, destroy: () => { watch.disconnect(); destroy?.() } }
    }
    specs[kind] = { ...spec, implementation: { ...spec.implementation, render } }
  }
  return specs as typeof defaultBlockSpecs
})()
