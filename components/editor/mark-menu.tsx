'use client'
// The paragraph's own menu, behind its drag handle: what the app's marks can do to it (unverified, a source).
import { createContext, useContext } from 'react'
import { SideMenuExtension } from '@blocknote/core/extensions'
import { useBlockNoteEditor, useComponentsContext, useExtensionState } from '@blocknote/react'
import { BookOpen, TriangleAlert } from 'lucide-react'
import { ActionIcon } from '@/components/ui/action-button'
import { useT } from '@/lib/client'

/** What the paragraph's own menu can do to a paragraph: mark it unverified, give it a source, take the source off. */
export const MarkContext = createContext<{ toggle: (id: string) => void; source: (id: string, edit: boolean) => void; remove: (id: string) => void } | null>(null)

/** The three things a paragraph's marks can do, for the paragraph `block`, in the paragraph's own menu (behind its drag handle). */
export function MarkEntries({ block }: { block: { id: string; content?: unknown } | undefined }) {
  const t = useT()
  const Menu = useComponentsContext()!.Generic.Menu
  const marks = useContext(MarkContext)
  if (!marks || !block || !Array.isArray(block.content)) return null
  const has = (type: string) => (block.content as { type: string }[]).some((c) => c.type === type)
  return (
    <>
      <Menu.Divider className="bn-menu-divider" />
      <Menu.Item className="bn-menu-item" aria-label={t('Mark as unverified')} aria-checked={has('unverified')} data-block-action="unverified" icon={<TriangleAlert size={16} />} checked={has('unverified')} onClick={() => marks.toggle(block.id)}>{t('Unverified')}</Menu.Item>
      <Menu.Item className="bn-menu-item" data-block-action="source" icon={<BookOpen size={16} />} onClick={() => marks.source(block.id, has('citation'))}>{t('Source')}…</Menu.Item>
      {has('citation') && <Menu.Item className="bn-menu-item" data-block-action="unsource" icon={<ActionIcon action="unlink" size={16} />} onClick={() => marks.remove(block.id)}>{t('Remove source')}</Menu.Item>}
    </>
  )
}

/** The block behind the drag handle that was pressed: the one its menu acts on. */
export function useHandleBlock() {
  const editor = useBlockNoteEditor()
  const hovered = useExtensionState(SideMenuExtension, { editor, selector: (s) => s?.block })
  return hovered ? editor.getBlock(hovered.id) : undefined
}

export function MarkItems() {
  return <MarkEntries block={useHandleBlock()} />
}
