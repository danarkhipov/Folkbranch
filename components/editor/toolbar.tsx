'use client'
// The bar of buttons for the selected text, and where it stands: over the keyboard on a phone, by the selection otherwise.
import { TextSelection } from '@tiptap/pm/state'
import { SuggestionMenu } from '@blocknote/core/extensions'
import { BasicTextStyleButton, ColorStyleButton, CreateLinkButton, DesktopFormattingToolbarController, FileCaptionButton, FileDeleteButton, FileDownloadButton, FilePreviewButton, FileRenameButton, FileReplaceButton, FormattingToolbar, PortalElementOverride, RenderInPortalElement, TableCellMergeButton, TextAlignButton, UIModeContext, useBlockNoteEditor, useComponentsContext, useDictionary, useEditorFocus, usePortalElement, useUIMode, useVirtualKeyboard, type FloatingUIOptions } from '@blocknote/react'
import { Menu as Dropdown } from '@mantine/core'
import { AtSign, IndentDecrease, IndentIncrease, KeyboardOff, Plus } from 'lucide-react'
import { ActionIcon } from '@/components/ui/action-button'
import { actionLabel } from '@/components/ui/actions'
import { Button } from '@/components/ui/button'
import { useT } from '@/lib/client'
import { BlockActions } from './block-menu'
import { TurnIntoItem, TypeButton } from './block-types'
import { MarkEntries } from './mark-menu'

/** "@": a person or a page in the text, chosen from the same list as typing @ gives. Over a selection it goes after the selected words. */
function MentionToolbarButton() {
  const t = useT()
  const Item = useComponentsContext()!.Generic.Menu.Item
  const editor = useBlockNoteEditor()
  return (
    <Item
      className="bn-menu-item"
      data-action="mention"
      icon={<AtSign size={16} />}
      onClick={() => {
        editor.transact((tr) => { tr.setSelection(TextSelection.near(tr.doc.resolve(tr.selection.to))) })
        editor.focus()
        editor.getExtension(SuggestionMenu)?.openSuggestionMenu('@')
      }}
    >{t('Mention a person')}</Item>
  )
}

/** The last button of the bar over the keyboard: puts the keyboard away (the text keeps what was typed). */
function HideKeyboardButton() {
  const t = useT()
  const Button = useComponentsContext()!.FormattingToolbar.Button
  return <Button className="bn-button bn-hide-keyboard" data-action="hide-keyboard" label={t('Hide the keyboard')} mainTooltip={t('Hide the keyboard')} icon={<KeyboardOff size={16} />} onClick={() => (document.activeElement as HTMLElement | null)?.blur()} />
}

function ToolbarMore() {
  const editor = useBlockNoteEditor()
  const block = editor.getTextCursorPosition().block
  const dict = useDictionary()
  const mobile = useUIMode() === 'mobile'
  const f = dict.formatting_toolbar
  const Menu = useComponentsContext()!.Generic.Menu
  const portal = usePortalElement()
  const t = useT()
  return (
    <Dropdown withinPortal={!!portal} portalProps={portal ? { target: portal } : undefined} trapFocus={false} position="bottom-end">
      <Dropdown.Target>
        {mobile ? (
          <Button variant="bare" type="button" className="bn-button" data-editor-more="" aria-label={dict.side_menu.drag_handle_label} onMouseDown={e => e.preventDefault()}><ActionIcon action="drag" size={18} /></Button>
        ) : (
          <Button variant="bare" type="button" className="bn-button" data-editor-more="" aria-label={t('More')} onMouseDown={e => e.preventDefault()}><ActionIcon action="more" size={18} /></Button>
        )}
      </Dropdown.Target>
      <Dropdown.Dropdown className="bn-menu-dropdown editor-more">
        <div className="bn-toolbar flex items-center justify-center">
          <TextAlignButton textAlignment="left" />
          <TextAlignButton textAlignment="center" />
          <TextAlignButton textAlignment="right" />
          <TextAlignButton textAlignment="justify" />
          {mobile && <BasicTextStyleButton basicTextStyle="underline" />}
          <BasicTextStyleButton basicTextStyle="strike" />
        </div>
        <Menu.Item className="bn-menu-item" icon={<IndentIncrease size={16} />} disabled={!editor.canNestBlock()} onClick={() => editor.nestBlock()}>{f.nest.tooltip}</Menu.Item>
        <Menu.Item className="bn-menu-item" icon={<IndentDecrease size={16} />} disabled={!editor.canUnnestBlock()} onClick={() => editor.unnestBlock()}>{f.unnest.tooltip}</Menu.Item>
        <Menu.Item className="bn-menu-item" data-action="undo" icon={<ActionIcon action="undo" size={16} />} onClick={() => editor.undo()}>{actionLabel('undo')}</Menu.Item>
        <Menu.Item className="bn-menu-item" data-action="redo" icon={<ActionIcon action="redo" size={16} />} onClick={() => editor.redo()}>{actionLabel('redo')}</Menu.Item>
        <MentionToolbarButton />
        <TurnIntoItem target={block} />
        <BlockActions block={block} />
        <MarkEntries block={block} />
        <Menu.Divider className="bn-menu-divider" />
        <Menu.Item className="bn-menu-item" data-block-action="delete" icon={<ActionIcon action="delete" size={16} />} onClick={() => editor.removeBlocks([block])}>{dict.drag_handle.delete_menuitem}</Menu.Item>
      </Dropdown.Dropdown>
    </Dropdown>
  )
}

function SelectionToolbar() {
  const mobile = useUIMode() === 'mobile'
  const editor = useBlockNoteEditor()
  const dict = useDictionary()
  return (
    <FormattingToolbar>
      <TypeButton />
      {mobile && <Button variant="bare" className="bn-button grid place-items-center" data-test="dragHandleAdd" aria-label={dict.side_menu.add_block_label} onMouseDown={e => e.preventDefault()} onClick={() => {
        const { block } = editor.getTextCursorPosition()
        if (!Array.isArray(block.content) || block.content.length) editor.setTextCursorPosition(editor.insertBlocks([{ type: 'paragraph' }], block, 'after')[0])
        editor.getExtension(SuggestionMenu)?.openSuggestionMenu('/')
      }}><Plus size={16} /></Button>}
      <TableCellMergeButton />
      <FileCaptionButton />
      <FileReplaceButton />
      <FileRenameButton />
      <FileDeleteButton />
      <FileDownloadButton />
      <FilePreviewButton />
      <BasicTextStyleButton basicTextStyle="bold" />
      <BasicTextStyleButton basicTextStyle="italic" />
      {!mobile && <BasicTextStyleButton basicTextStyle="underline" />}
      <CreateLinkButton />
      <ColorStyleButton />
      {Array.isArray(editor.getTextCursorPosition().block.content) && <PortalElementOverride target={document.body}><ToolbarMore /></PortalElementOverride>}
      {mobile && <HideKeyboardButton />}
    </FormattingToolbar>
  )
}

/**
 * The bar of buttons for the text: over the keyboard while it is up and the cursor is in the text, by the selection otherwise.
 * BlockNote's own switch between the two takes the first height it sees for "no keyboard", so in a page opened with the keyboard up
 * already (a new page, Enter in its title) its bar never came; this one asks the window (components/editor-keyboard.ts).
 */
export function TextToolbar({ up, floatingUIOptions }: { up: boolean; floatingUIOptions?: FloatingUIOptions }) {
  // Publishes where the keyboard's top is (--bn-vv-*), by which the bar is placed.
  useVirtualKeyboard()
  const focused = useEditorFocus({ includeEditorUI: true })
  if (!up) return <DesktopFormattingToolbarController portalElement={floatingUIOptions ? document.body : undefined} formattingToolbar={SelectionToolbar} floatingUIOptions={floatingUIOptions} />
  if (!focused) return null
  return (
    <RenderInPortalElement target={document.body}>
      <UIModeContext.Provider value="mobile"><div className="bn-mobile-formatting-toolbar"><SelectionToolbar /></div></UIModeContext.Provider>
    </RenderInPortalElement>
  )
}
