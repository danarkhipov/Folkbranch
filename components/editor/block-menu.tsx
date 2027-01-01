'use client'
// The menu behind a block's drag handle, and the handle itself.
import { useEffect, useRef } from 'react'
import { AddBlockButton, BlockColorsItem, DragHandleButton, DragHandleMenu, RemoveBlockItem, SideMenu, TableColumnHeaderItem, TableRowHeaderItem, useBlockNoteEditor, useComponentsContext, useDictionary, type SideMenuProps } from '@blocknote/react'
import { ArrowDown, ArrowUp, CopyPlus, Palette } from 'lucide-react'
import { ActionIcon } from '@/components/ui/action-button'
import { useT } from '@/lib/client'
import { TurnIntoItem } from './block-types'
import { MarkItems, useHandleBlock } from './mark-menu'

type AnyBlock = { type: string; props: unknown; content?: unknown; children: AnyBlock[] }
/** A block as new: the same kind, props and text, without its id (and its children's), so the copy is a block of its own. */
const fresh = (b: AnyBlock): AnyBlock => ({ type: b.type, props: b.props, content: b.content, children: b.children.map(fresh) })

/**
 * The menu behind a block's drag handle, the way Notion orders it: what the block is (turn into, colour), a copy of it, the
 * app's own marks (unverified, source), and Delete last, in red. Dragging the same handle moves the block.
 */
function BlockMenu() {
  const t = useT()
  const block = useHandleBlock()
  const dict = useDictionary()
  return (
    <DragHandleMenu>
      <SubmenusInside />
      <TurnIntoItem />
      <BlockColorsItem><span className="flex items-center gap-2"><Palette size={16} />{t('Color')}</span></BlockColorsItem>
      {block && <BlockActions block={block} />}
      <TableRowHeaderItem>{dict.drag_handle.header_row_menuitem}</TableRowHeaderItem>
      <TableColumnHeaderItem>{dict.drag_handle.header_column_menuitem}</TableColumnHeaderItem>
      <MarkItems />
      <BlockMenuDelete label={dict.drag_handle.delete_menuitem} />
    </DragHandleMenu>
  )
}

/**
 * The menus that open beside the block's menu ("Turn into", "Colours") stay inside the card: it is cut at the card's edge, and in a
 * narrow card there is no room beside it for the longer names (Russian, German). They then stand partly over the first menu.
 */
function SubmenusInside() {
  const here = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const own = here.current?.closest<HTMLElement>('.bn-menu-dropdown')
    const root = here.current?.closest<HTMLElement>('.bn-root, .bn-container') ?? document.body
    const card = here.current?.closest('aside.panel')
    if (!own) return
    const fit = () => {
      const edge = Math.min(window.innerWidth, card?.getBoundingClientRect().right ?? Infinity) - 8
      for (const menu of root.querySelectorAll<HTMLElement>('.bn-menu-dropdown')) {
        if (menu === own) continue
        const now = parseFloat(menu.style.marginLeft) || 0
        const next = Math.min(0, Math.round(edge - (menu.offsetWidth + menu.getBoundingClientRect().left - now)))
        if (next !== now) menu.style.marginLeft = next ? `${next}px` : ''
      }
    }
    const seen = new MutationObserver(fit)
    seen.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['style'] })
    return () => seen.disconnect()
  }, [])
  return <span ref={here} hidden />
}

function BlockMenuDelete({ label }: { label: string }) {
  const Menu = useComponentsContext()!.Generic.Menu
  return (
    <>
      <Menu.Divider className="bn-menu-divider" />
      <RemoveBlockItem><span data-block-action="delete" className="bn-menu-danger flex items-center gap-2"><ActionIcon action="delete" size={16} />{label}</span></RemoveBlockItem>
    </>
  )
}

export const ParagraphSideMenu = (props: SideMenuProps) => (
  <SideMenu {...props}>
    {/* On a tablet only the handle: both are 44 px wide there, and the plus would lie over the edge of the page list. A line is added with Enter, a block with "/". */}
    {!window.matchMedia('(pointer: coarse) and (min-width: 700px)').matches && <AddBlockButton />}
    <DragHandleButton {...props} dragHandleMenu={BlockMenu} />
  </SideMenu>
)
export function BlockActions({ block }: { block: NonNullable<ReturnType<typeof useHandleBlock>> }) {
  const Menu = useComponentsContext()!.Generic.Menu
  const editor = useBlockNoteEditor()
  const t = useT()
  const move = (up: boolean) => {
    editor.setTextCursorPosition(block)
    if (up) editor.moveBlocksUp()
    else editor.moveBlocksDown()
  }
  return <>
    <Menu.Divider className="bn-menu-divider" />
    <Menu.Item className="bn-menu-item" data-block-action="duplicate" icon={<CopyPlus size={16} />} onClick={() => editor.insertBlocks([fresh(block as never) as never], block, 'after')}>{t('Duplicate')}</Menu.Item>
    <Menu.Item className="bn-menu-item" icon={<ArrowUp size={16} />} disabled={!editor.getPrevBlock(block)} onClick={() => move(true)}>{t('Move up')}</Menu.Item>
    <Menu.Item className="bn-menu-item" icon={<ArrowDown size={16} />} disabled={!editor.getNextBlock(block)} onClick={() => move(false)}>{t('Move down')}</Menu.Item>
  </>
}
