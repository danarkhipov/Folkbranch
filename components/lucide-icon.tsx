'use client'
// Any Lucide icon by its name, loaded when first shown. The catalogue's icons are drawn from components/genogram-icons.tsx;
// this module comes only when a marker of the archive's own uses another one.
import { useEffect, useState } from 'react'
import { Icon, Tag, type LucideProps } from 'lucide-react'
import { loadedIconNode, loadIconNode } from '@/lib/lucide-load'

export default function LucideIcon({ name, ...props }: LucideProps & { name: string }) {
  const [got, setGot] = useState(() => ({ name, node: loadedIconNode(name) }))
  useEffect(() => {
    if (loadedIconNode(name) !== undefined) return
    let live = true
    void loadIconNode(name).then((node) => { if (live) setGot({ name, node }) })
    return () => { live = false }
  }, [name])
  const node = (got.name === name ? got.node : undefined) ?? loadedIconNode(name)
  // While it loads, and for a name Lucide does not know, a plain tag of the same size.
  return node ? <Icon iconNode={node} {...props} /> : <Tag {...props} />
}
