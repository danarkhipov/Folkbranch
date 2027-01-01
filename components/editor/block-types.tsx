'use client'
// "Turn into" and "/": the list of the kinds a block can be, and the button on the toolbar that opens it.
import { createContext, useContext, useEffect } from 'react'
import { SuggestionMenu } from '@blocknote/core/extensions'
import { getDefaultReactSlashMenuItems, useBlockNoteEditor, useComponentsContext, useDictionary, useEditorState, useExtensionState, type DefaultReactSuggestionItem } from '@blocknote/react'
import { ChevronDown, Repeat2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useT } from '@/lib/client'
import { BLOCK_TYPES, BlockTypeMenu, matchesType, useBlockLabel, type BlockOption } from '../ui/block-type-menu'
import { withLucide } from '../editor-icons'
import { useHandleBlock } from './mark-menu'

export const OpenTypes = createContext<(ids: string[]) => void>(() => {})

export function TurnIntoItem({ target }: { target?: ReturnType<typeof useHandleBlock> }) {
  const t = useT()
  const Menu = useComponentsContext()!.Generic.Menu
  const open = useContext(OpenTypes)
  const hovered = useHandleBlock()
  const block = target ?? hovered
  if (!block || !Array.isArray(block.content)) return null
  return <Menu.Item className="bn-menu-item" data-block-action="turn-into" icon={<Repeat2 size={16} />} onClick={() => open([block.id])}>{t('Turn into')}</Menu.Item>
}

export function TypeButton() {
  const editor = useBlockNoteEditor()
  const open = useContext(OpenTypes)
  const label = useBlockLabel()
  const blocks = useEditorState({ editor, selector: ({ editor }) => editor.getSelection()?.blocks ?? [editor.getTextCursorPosition().block] })
  const current = blocks.length && BLOCK_TYPES.find(k => matchesType(blocks[0], k))
  if (!current || blocks.some(b => !Array.isArray(b.content))) return null
  return <Button variant="bare" type="button" className="bn-button bn-type-compact inline-flex items-center justify-center" aria-haspopup="listbox" aria-label={label(current)}
    onMouseDown={e => e.preventDefault()} onClick={() => open(blocks.map(b => b.id))}>
    <current.icon size={16} /><span className="sr-only">{label(current)}</span><ChevronDown size={12} />
  </Button>
}

export function EditorTypes({ ids, close, pages }: { ids: string[] | null; close: () => void; pages: DefaultReactSuggestionItem[] }) {
  const editor = useBlockNoteEditor()
  const dict = useDictionary()
  const t = useT()
  const label = useBlockLabel()
  const slash = editor.getExtension(SuggestionMenu)!
  const state = useExtensionState(SuggestionMenu)
  useEffect(() => {
    slash.addSuggestionMenu({ triggerCharacter: '/' })
    return () => slash.removeSuggestionMenu('/')
  }, [slash])
  const active = state?.show && state.triggerCharacter === '/'
  if (!active && !ids) return null
  const block = ids ? editor.getBlock(ids[0]) : editor.getTextCursorPosition().block
  if (!block || !editor.domElement) return null
  const query = active ? state.query : ''
  // With + the query is the entire new line. Typing / leaves the trigger in the document.
  const text = Array.isArray(block.content) ? block.content.map(part => part.type === 'text' ? part.text : '\uFFFC').join('') : ''
  const convert = !!ids || (text !== query && text !== '/' + query)
  const defaults = withLucide(getDefaultReactSlashMenuItems(editor))
  const types: BlockOption[] = BLOCK_TYPES.filter(k => k.type in editor.schema.blockSchema).map(kind => {
    const original = defaults.find(d => d.key === kind.key)
    return {
      key: kind.key, title: label(kind), badge: original?.badge, aliases: [...(original?.aliases ?? []), original?.title ?? ''],
      icon: <kind.icon size={16} />, current: convert && matchesType(block, kind),
      onItemClick: () => {
        if (!Array.isArray(block.content)) return original?.onItemClick()
        editor.transact(() => {
          for (const id of ids ?? [block.id]) {
            const target = editor.getBlock(id)
            if (target && !matchesType(target, kind)) editor.updateBlock(id, { type: kind.type, props: kind.level ? { level: kind.level } : {} } as never)
          }
        })
      },
    }
  })
  const extra = ids ? [] : [...defaults.filter(d => !types.some(k => k.key === d.key)), ...pages]
  return <BlockTypeMenu title={convert ? t('Turn into') : dict.side_menu.add_block_label}
    empty={dict.suggestion_menu.no_items_title} options={[...types, ...extra]} query={active ? query : undefined}
    anchor={editor.domElement.querySelector<HTMLElement>(`[data-id="${CSS.escape(block.id)}"] .bn-inline-content`) ?? editor.domElement}
    caret={active ? state.referencePos : undefined}
    onClose={() => { if (active) slash.closeMenu(); close() }}
    onChoose={item => {
      if (active) { slash.closeMenu(); slash.clearQuery() }
      close()
      editor.focus()
      item.onItemClick()
    }} />
}
