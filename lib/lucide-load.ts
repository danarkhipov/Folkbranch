// Any Lucide icon's drawing, fetched when first needed: the list of loaders for every icon is large, so this module is
// only ever imported lazily (components/lucide-icon.tsx for the screen, lib/print-marks.ts for paper).
import { dynamicIconImports } from 'lucide-react/dynamic'
import type { IconNode } from 'lucide-react'
import { lucideName } from './icon-search'

const cache = new Map<string, IconNode | null>()

/** The icon's drawing as Lucide describes it, at once if it has been fetched before. */
export const loadedIconNode = (name: string) => cache.get(name)

/** The icon's drawing, by its name or an older one; null for a name Lucide does not know or a file that will not load. */
export async function loadIconNode(name: string): Promise<IconNode | null> {
  if (cache.has(name)) return cache.get(name)!
  const known = lucideName(name)
  const load = known ? (dynamicIconImports as Record<string, (() => Promise<{ __iconData?: { node: IconNode } }>) | undefined>)[known] : undefined
  let node: IconNode | null = null
  try {
    node = (await load?.())?.__iconData?.node ?? null
  } catch {
    // A chunk that will not load: drawn as the plain tag, and tried again next time.
    return null
  }
  cache.set(name, node)
  return node
}
