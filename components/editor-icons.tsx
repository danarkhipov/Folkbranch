'use client'
import { forwardRef, isValidElement, type ComponentType, type ReactNode } from 'react'
import { Button, Menu } from '@mantine/core'
import { components as mantine } from '@blocknote/mantine'
import { useDictionary, type Components, type DefaultReactSuggestionItem } from '@blocknote/react'
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, AudioLines, Bold, Captions, Check, ChevronDown, ChevronRight, Code, Download, ExternalLink, Eye, File, FileX,
  GripVertical, Heading1, Heading2, Heading3, Heading4, Heading5, Heading6, Image, ImageUp, IndentDecrease, IndentIncrease, Italic, Link2, List, ListCollapse,
  ListOrdered, ListTodo, MessageSquarePlus, Minus, Pilcrow, Plus, Quote, SquareCode, Strikethrough, Table, TableCellsMerge, TextCursorInput, Trash2, Type,
  Underline, Unlink, Video, type LucideIcon, type LucideProps,
} from 'lucide-react'

/**
 * The page editor's own interface (formatting toolbar, side menu, slash menu, block type list, colour picker, link toolbar,
 * table handles, menus) is BlockNote's, and BlockNote draws it with react-icons. The app has one icon set, Lucide, so every
 * icon BlockNote would draw is chosen here instead: the pieces that take an icon get a Lucide one (by what the control does,
 * never by what it was drawn with), and the three that draw one of their own (the list's tick and arrow, the select's arrow)
 * are rebuilt. tests/ui/editor-icons.mjs opens every popup and fails on any svg that is not Lucide.
 * Sizes are the app's: 16 px, 2 px stroke (components/ui/icon-button.tsx).
 */
const SIZE = 16
const draw = (Icon: LucideIcon, extra?: LucideProps & { 'data-test'?: string }) => <Icon size={SIZE} strokeWidth={2} aria-hidden {...extra} />

/** What each slash-menu entry of BlockNote shows (the key is BlockNote's own). */
const SLASH: Record<string, LucideIcon> = {
  paragraph: Pilcrow, heading: Heading1, heading_2: Heading2, heading_3: Heading3, heading_4: Heading4, heading_5: Heading5, heading_6: Heading6,
  toggle_heading: Heading1, toggle_heading_2: Heading2, toggle_heading_3: Heading3, quote: Quote, toggle_list: ListCollapse, bullet_list: List,
  numbered_list: ListOrdered, check_list: ListTodo, code_block: SquareCode, divider: Minus, table: Table, image: Image, video: Video, audio: AudioLines, file: File, page_break: FileX,
}
/** The slash menu of BlockNote with Lucide icons, and without the emoji picker (the app has no emoji). */
export const withLucide = (items: DefaultReactSuggestionItem[]) =>
  items.filter((item) => (item as { key?: string }).key !== 'emoji').map((item) => {
    const Icon = SLASH[(item as { key?: string }).key ?? '']
    return Icon ? { ...item, icon: <Icon size={SIZE} strokeWidth={2} aria-hidden /> } : item
  })

const texts = (value: unknown): string[] => (typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(texts) : [])

/** The icon of a toolbar button, found by its test name (BlockNote sets it on the basic ones) or by its tooltip. */
function useToolbarIcon(props: { 'data-test'?: string; mainTooltip?: string; icon?: ReactNode }): ReactNode {
  const dict = useDictionary()
  const f = dict.formatting_toolbar
  const l = dict.link_toolbar
  const byTest: Record<string, LucideIcon> = {
    bold: Bold, italic: Italic, underline: Underline, strike: Strikethrough, code: Code, createLink: Link2, nestBlock: IndentIncrease, unnestBlock: IndentDecrease,
    alignTextLeft: AlignLeft, alignTextCenter: AlignCenter, alignTextRight: AlignRight, alignTextJustify: AlignJustify,
  }
  const test = props['data-test']
  if (test && byTest[test]) return draw(byTest[test])
  const tip = props.mainTooltip
  if (!tip) return props.icon
  const is = (value: unknown) => texts(value).includes(tip)
  if (is(f.file_caption.tooltip)) return draw(Captions)
  if (is(f.file_replace.tooltip)) return draw(ImageUp)
  if (is(f.file_rename.tooltip)) return draw(TextCursorInput)
  if (is(f.file_download.tooltip)) return draw(Download)
  if (is(f.file_delete.tooltip)) return draw(Trash2)
  if (is(f.file_preview_toggle.tooltip)) return draw(Eye)
  if (is(f.comment.tooltip)) return draw(MessageSquarePlus)
  if (is(f.table_cell_merge.tooltip)) return draw(TableCellsMerge)
  if (is(l.open.tooltip)) return draw(ExternalLink)
  if (is(l.delete.tooltip)) return draw(Unlink)
  return props.icon
}

// BlockNote's components take props that differ per skin; these wrappers only pass them on.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = { [prop: string]: any }

const MantineButton = mantine.FormattingToolbar.Button as ComponentType<Any>
const ToolbarButton = forwardRef<HTMLButtonElement, Any>(function ToolbarButton(props, ref) {
  const icon = useToolbarIcon(props as never)
  return <MantineButton {...props} icon={icon} ref={ref as never} />
})

const BLOCK_TYPES = (dict: ReturnType<typeof useDictionary>): [string, LucideIcon][] =>
  (Object.keys(SLASH) as (keyof typeof dict.slash_menu)[]).filter((k) => k in dict.slash_menu).map((k) => [dict.slash_menu[k].title, SLASH[k as string]])

/** The list that turns a block into a heading, a list, a quote: the same list as BlockNote's, with Lucide icons. */
const ToolbarSelect = forwardRef<HTMLDivElement, { className?: string; items: { text: string; icon: ReactNode; onClick: () => void; isSelected: boolean; isDisabled?: boolean }[]; isDisabled?: boolean; portalElement: HTMLElement | null; preventFocusOnOpen?: boolean }>(function ToolbarSelect(
  { className, items, isDisabled, portalElement, preventFocusOnOpen },
  ref,
) {
  const dict = useDictionary()
  const icons = new Map(BLOCK_TYPES(dict))
  const shown = items.map((item) => ({ ...item, icon: icons.has(item.text) ? draw(icons.get(item.text)!) : item.icon }))
  const current = shown.find((item) => item.isSelected)
  if (!current) return null
  return (
    <Menu
      withinPortal={!!portalElement}
      portalProps={portalElement ? { target: portalElement } : undefined}
      transitionProps={{ exitDuration: 0 }}
      disabled={isDisabled}
      trapFocus={!preventFocusOnOpen && undefined}
      middlewares={{ flip: true, shift: true, inline: false, size: true }}
    >
      <Menu.Target>
        <Button onMouseDown={(e) => e.preventDefault()} leftSection={current.icon} rightSection={draw(ChevronDown, { size: 14 })} size="xs" variant="subtle" disabled={isDisabled}>{current.text}</Button>
      </Menu.Target>
      <Menu.Dropdown className={className} ref={ref}>
        {shown.map((item) => (
          <Menu.Item key={item.text} onClick={item.onClick} leftSection={item.icon} rightSection={item.isSelected ? draw(Check, { size: 12, className: 'bn-tick-icon' }) : <div className="bn-tick-space" />} disabled={item.isDisabled}>{item.text}</Menu.Item>
        ))}
      </Menu.Dropdown>
    </Menu>
  )
})

/** A row of a menu: its own tick and, for a submenu, its own arrow. */
const MenuItem = forwardRef<HTMLButtonElement, Any & { checked?: boolean; disabled?: boolean; subTrigger?: boolean; onClick?: () => void }>(function MenuItem(
  { className, children, icon, checked, disabled, subTrigger, onClick, ...rest },
  ref,
) {
  const Item = (subTrigger ? Menu.Sub.Item : Menu.Item) as ComponentType<Any>
  const right = checked ? draw(Check, { size: 12 }) : checked === false ? <div className="bn-tick-space" /> : subTrigger ? draw(ChevronRight, { size: 14 }) : null
  return <Item className={className} ref={ref as never} leftSection={icon} rightSection={right} onClick={onClick} disabled={disabled} {...rest}>{children}</Item>
})

/** The side menu's two buttons: BlockNote puts the click and the test name on the icon; they belong on the button. */
const MantineSideButton = mantine.SideMenu.Button as ComponentType<Any>
const SideButton = forwardRef<HTMLButtonElement, Any>(function SideButton(props, ref) {
  const mark = isValidElement(props.icon) ? (props.icon.props as { 'data-test'?: string; onClick?: () => void }) : null
  const add = mark?.['data-test'] === 'dragHandleAdd'
  const icon = mark ? draw(add ? Plus : GripVertical, { size: add ? 16 : 18 }) : props.icon
  return <MantineSideButton {...props} onClick={props.onClick ?? mark?.onClick} data-test={mark?.['data-test']} icon={icon} ref={ref as never} />
})

/** A table's handle (the dots on a row or column) and the plus at its edge. */
const MantineTableRoot = mantine.TableHandle.Root as ComponentType<Any>
const TableRoot = forwardRef<HTMLDivElement, Any>(function TableRoot(props, ref) {
  const kids = props.children
  const mark = isValidElement(kids) ? (kids.props as { 'data-test'?: string }) : null
  return <MantineTableRoot {...props} ref={ref as never}>{mark ? draw(GripVertical, { size: 18, 'data-test': mark['data-test'] }) : kids}</MantineTableRoot>
})
const MantineExtend = mantine.TableHandle.ExtendButton as ComponentType<Any>
const ExtendButton = forwardRef<HTMLButtonElement, Any>(function ExtendButton(props, ref) {
  const mark = isValidElement(props.children) ? (props.children.props as { 'data-test'?: string }) : null
  return <MantineExtend {...props} ref={ref as never}>{mark ? draw(Plus, { size: 16, 'data-test': mark['data-test'] }) : props.children}</MantineExtend>
})

/** The two inputs of the link form show an icon of their own (the link, the text). */
const MantineInput = mantine.Generic.Form.TextInput as ComponentType<Any>
const FormInput = forwardRef<HTMLInputElement, Any>(function FormInput(props, ref) {
  const dict = useDictionary()
  const placeholder = props.placeholder as string | undefined
  const icon = props.icon ? draw(placeholder === dict.link_toolbar.form.title_placeholder ? Type : Link2) : props.icon
  return <MantineInput {...props} icon={icon} ref={ref as never} />
})

/** BlockNote's components (as the Mantine skin has them) with every icon from Lucide. */
export const lucideComponents: Components = {
  ...mantine,
  FormattingToolbar: { ...mantine.FormattingToolbar, Button: ToolbarButton as never, Select: ToolbarSelect as never },
  LinkToolbar: { ...mantine.LinkToolbar, Button: ToolbarButton as never, Select: ToolbarSelect as never },
  SideMenu: { ...mantine.SideMenu, Button: SideButton as never },
  TableHandle: { ...mantine.TableHandle, Root: TableRoot as never, ExtendButton: ExtendButton as never },
  Generic: {
    ...mantine.Generic,
    Form: { ...mantine.Generic.Form, TextInput: FormInput as never },
    Menu: { ...mantine.Generic.Menu, Item: MenuItem as never },
    Toolbar: { ...mantine.Generic.Toolbar, Button: ToolbarButton as never, Select: ToolbarSelect as never },
  },
}
