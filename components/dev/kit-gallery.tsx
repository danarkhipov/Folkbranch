'use client'
// The kit gallery (app/dev/kit): every kit component in every variant, size and state, light theme. Not part of the product:
// the route answers 404 in a production build unless KIT_GALLERY=1. tests/ui/kit-gallery.mjs measures what is drawn here.
// `data-force-focus` draws the real focus ring on an element without moving focus, so the focused look sits next to the resting one.
import { useState, type ReactNode } from 'react'
import { Download, Plus, Trash2, Pencil, MoreHorizontal, History, Star, List, Network } from 'lucide-react'
import { Button, type ButtonSize, type ButtonVariant } from '@/components/ui/button'
import { IconButton, DialogControl } from '@/components/ui/icon-button'
import { Chip } from '@/components/ui/chip'
import { Input } from '@/components/ui/input'
import { SearchField } from '@/components/ui/search-field'
import { Textarea } from '@/components/ui/textarea'
import { PickerButton, Select } from '@/components/ui/select'
import { Switch, SwitchRow } from '@/components/ui/switch'
import { CheckMark, CheckRow, Checkbox, Radio } from '@/components/ui/checkbox'
import { DateInput } from '@/components/ui/date-input'
import { Segmented } from '@/components/ui/segmented'
import { ChoiceCard, ChoiceGroup } from '@/components/ui/choice-card'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { EmptyState } from '@/components/ui/empty-state'
import { Disclosure } from '@/components/ui/section'
import { AppProvider, type AppCtx } from '@/lib/client'
import { Field } from '@/components/ui/field'
import { ACTION_NAMES, ACTIONS } from '@/components/ui/actions'
import { ActionButton, ActionIcon } from '@/components/ui/action-button'
import { CloseButton } from '@/components/ui/icon-button'
import { Panel, PanelBody, PanelFooter, PanelHeader } from '@/components/ui/panel'
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from '@/components/ui/menu'
import { ConfirmDialog } from '@/components/ui/alert-dialog'
import { Kbd } from '@/components/ui/kbd'

const VARIANTS: ButtonVariant[] = ['primary', 'secondary', 'ghost', 'danger', 'bar', 'pill', 'dashed', 'link']
const SIZES: ButtonSize[] = ['xs', 'sm', 'md', 'lg']
const FORCE = { 'data-force-focus': '' } as const

function Block({ title, children, dir }: { title: string; children: ReactNode; dir?: 'rtl' }) {
  return (
    <section data-gallery-block={title} dir={dir} className="flex min-w-0 flex-col gap-2 border-t border-border pt-3">
      <h2 className="font-serif text-lg font-medium">{title}</h2>
      {children}
    </section>
  )
}
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-xs text-ink-faint">{label}</span>
      <div className="flex min-w-0 flex-wrap items-center gap-2">{children}</div>
    </div>
  )
}

export function KitGallery() {
  const [search, setSearch] = useState('')
  const [tab, setTab] = useState('a')
  const [on, setOn] = useState(true)
  const [pick, setPick] = useState('x')
  const [sel, setSel] = useState(true)
  const [seg, setSeg] = useState('a')
  const [card, setCard] = useState('a')
  const [panel, setPanel] = useState(true)
  const [asking, setAsking] = useState(false)
  const [answer, setAnswer] = useState('')
  return (
    <main data-kit-gallery className="mx-auto flex max-w-[56rem] flex-col gap-6 bg-background px-4 py-6 text-ink">
      <h1 className="font-serif text-2xl">Kit gallery</h1>

      <Block title="Button: variants and sizes">
        {VARIANTS.map((v) => (
          <Row key={v} label={`${v}: xs 28, sm 32, md 36, lg 44`}>
            {SIZES.map((s) => <Button key={s} variant={v} size={s}>{v} {s}</Button>)}
          </Row>
        ))}
      </Block>

      <Block title="Button: states">
        {VARIANTS.map((v) => (
          <Row key={v} label={`${v}: default, disabled, loading, focus ring, pressed (on), danger tone`}>
            <Button variant={v}>Save</Button>
            <Button variant={v} disabled>Disabled</Button>
            <Button variant={v} loading>Saving</Button>
            <Button variant={v} {...FORCE}>Focused</Button>
            <Button variant={v} on>On</Button>
            <Button variant={v} tone="danger">Delete</Button>
          </Row>
        ))}
        <Row label="icons: leading, trailing, both, icon-only (aria-label)">
          <Button variant="secondary" leading={Download}>Export</Button>
          <Button variant="primary" trailing={Plus}>Add person</Button>
          <Button variant="bar" leading={History} trailing={MoreHorizontal}>History</Button>
          <Button variant="secondary" icon aria-label="Add"><Plus size={16} /></Button>
          <Button variant="bar" icon aria-label="Edit"><Pencil size={16} /></Button>
        </Row>
        <Row label="asChild: a link that looks like a button">
          <Button asChild variant="secondary"><a href="#kit">Open the list</a></Button>
        </Row>
      </Block>

      <Block title="Button: long labels, ru, de">
        <Row label="long English">
          <Button variant="secondary" className="max-w-full">Restore from the archive copy and keep the photos</Button>
        </Row>
        <Row label="ru">
          <Button variant="primary">{'Восстановить из резервной копии'}</Button>
          <Button variant="secondary" leading={Download}>{'Скачать семейный архив'}</Button>
        </Row>
        <Row label="de">
          <Button variant="secondary">Wiederherstellungsschlüssel kopieren</Button>
          <Button variant="bar">Datenschutzeinstellungen</Button>
        </Row>
      </Block>

      <Block title="Button: right to left" dir="rtl">
        <Row label="rtl">
          <Button variant="primary" leading={Plus}>إضافة شخص جديد</Button>
          <Button variant="secondary">إلغاء</Button>
          <Button variant="link">عرض الكل</Button>
        </Row>
      </Block>

      <Block title="IconButton">
        {(['quiet', 'danger', 'accent'] as const).map((tone) => (
          <Row key={tone} label={`${tone}: xs 28, sm 32, md 36, lg 44; pressed; disabled; focus ring`}>
            {SIZES.map((s) => <IconButton key={s} icon={Pencil} aria-label={`Edit ${tone} ${s}`} size={s} tone={tone} />)}
            <IconButton icon={Star} aria-label={`Star ${tone}`} tone={tone} pressed />
            <IconButton icon={Trash2} aria-label={`Remove ${tone}`} tone={tone} disabled />
            <IconButton icon={Trash2} aria-label={`Focused ${tone}`} tone={tone} {...FORCE} />
          </Row>
        ))}
        <Row label="DialogControl: close, expand, collapse, full screen">
          <DialogControl kind="close" />
          <DialogControl kind="expand" />
          <DialogControl kind="collapse" />
          <DialogControl kind="fullscreen" />
        </Row>
      </Block>

      <Block title="Chip">
        <Row label="status tones (not pressable)">
          {(['neutral', 'accent', 'success', 'warning', 'danger', 'info'] as const).map((t) => <Chip key={t} tone={t}>{t}</Chip>)}
        </Row>
        <Row label="sizes, leading icon, removable">
          <Chip size="sm" leading={<Star size={12} aria-hidden />}>small</Chip>
          <Chip size="md">medium</Chip>
          <Chip tone="info" onRemove={() => {}} removeLabel="Remove tag">Removable tag</Chip>
          <Chip tone="neutral">A rather long label that has to stay inside its chip without breaking the row</Chip>
        </Row>
        <Row label="choice chips: resting, chosen, disabled, focus ring">
          <Chip onClick={() => setSel(!sel)} selected={!sel}>Resting</Chip>
          <Chip onClick={() => setSel(!sel)} selected={sel}>Chosen</Chip>
          <Chip onClick={() => {}} selected={false} disabled>Disabled</Chip>
          <Chip onClick={() => {}} selected={false} {...FORCE}>Focused</Chip>
          <Chip onClick={() => {}} selected={false}>{'Где и когда он родился?'}</Chip>
        </Row>
      </Block>

      <Block title="Fields: resting and focused, side by side">
        <Row label="Input: resting, focus ring, invalid, disabled, long placeholder">
          <Input aria-label="Name" defaultValue="Anna Woods" className="max-w-56" />
          <Input aria-label="Name, focused" defaultValue="Anna Woods" className="max-w-56" {...FORCE} />
          <Input aria-label="Name, invalid" aria-invalid defaultValue="" placeholder="Required" className="max-w-56" />
          <Input aria-label="Name, disabled" disabled defaultValue="Locked" className="max-w-56" />
          <Input aria-label="Long placeholder" placeholder="Wiederherstellungsschlüssel eingeben oder einfügen" className="max-w-72" />
        </Row>
        <Row label="Field with a label and a hint">
          <Field label="Maiden name" hint="Leave empty when unknown."><Input defaultValue="Smith" className="w-56" /></Field>
          <Field label="Фамилия при рождении"><Input defaultValue="Иванова" className="w-56" /></Field>
        </Row>
        <Row label="Field: stacked with hint, error and required marker; inline; disabled">
          <Field label="Given name" required hint="As on the birth record."><Input defaultValue="Anna" className="w-56" /></Field>
          <Field label="Year of death" error="Not a real year"><Input defaultValue="19x4" className="w-56" /></Field>
          <Field label="Other parent" layout="inline"><Select aria-label="Other parent" value={pick} onChange={setPick} className="w-40" options={[{ value: 'x', label: 'Helen' }, { value: 'y', label: 'Ivan' }]} /></Field>
          <Field label="Locked"><Input defaultValue="Read only" disabled className="w-56" /></Field>
        </Row>
        <Row label="Input: sizes md 36 and sm 32, search icon, mono, focus ring">
          <Input aria-label="Medium" defaultValue="md" className="w-32" />
          <Input aria-label="Small" size="sm" defaultValue="sm" className="w-32" />
          <SearchField aria-label="Search" value={search} onValueChange={setSearch} placeholder="Search" className="w-44" />
          <Input aria-label="Key" mono defaultValue="sk-0000-0000" className="w-44" />
          <Input aria-label="Small, focused" size="sm" defaultValue="sm" className="w-32" {...FORCE} />
        </Row>
        <Row label="Input variant inline: the frameless text of a card, resting and focus ring">
          <Input variant="inline" aria-label="Inline value" defaultValue="Tver" className="w-32" />
          <Input variant="inline" aria-label="Inline value, focused" defaultValue="Tver" className="w-32" {...FORCE} />
        </Row>
        <Row label="Date input: empty, a date, a wrong date">
          {/* The date box asks the app for its words and the person's date format: a stub with the English ones. */}
          <AppProvider value={{ t: (s: string) => s, dates: { lang: 'en', format: 'auto' } } as unknown as AppCtx}>
            <DateInput label="Born" value="" onChange={() => {}} />
            <DateInput label="Died" value="1887-04-09" onChange={() => {}} />
            <DateInput label="Wrong" value="1887-13-45" onChange={() => {}} />
          </AppProvider>
        </Row>
        <Row label="Textarea: grows with its text; prose spell-checks">
          <Textarea aria-label="Story" prose grow defaultValue="A longer text that the browser may spell-check." className="max-w-64" />
        </Row>
        <Row label="Textarea (kit): resting, focus ring">
          <Textarea aria-label="Note" rows={2} defaultValue="A short note." className="max-w-64" />
          <Textarea aria-label="Note, focused" rows={2} defaultValue="A short note." className="max-w-64" {...FORCE} />
        </Row>
        <Row label="Select: field, small, quiet; focus ring">
          <div className="w-44"><Select aria-label="Role" value={pick} onChange={setPick} options={[{ value: 'x', label: 'Can edit' }, { value: 'y', label: 'Can read' }]} /></div>
          <div className="w-36"><Select size="sm" aria-label="Role, small" value={pick} onChange={setPick} options={[{ value: 'x', label: 'Can edit' }, { value: 'y', label: 'Can read' }]} /></div>
          <Select size="quiet" aria-label="Role, quiet" value={pick} onChange={setPick} options={[{ value: 'x', label: 'Can edit' }, { value: 'y', label: 'Can read' }]} />
          <div className="w-44"><Select aria-label="Role, focused" value={pick} onChange={setPick} data-force-focus="" options={[{ value: 'x', label: 'Can edit' }, { value: 'y', label: 'Can read' }]} /></div>
        </Row>
        <Row label="Select: searchable, and the picker button of a person or a kind">
          <div className="w-52"><Select searchable aria-label="Language" searchPlaceholder="Find a language" emptyText="Nothing found" value={pick} onChange={setPick} options={[{ value: 'x', label: 'English' }, { value: 'y', label: 'Русский' }, { value: 'z', label: 'Deutsch' }]} /></div>
          <div className="w-52"><PickerButton aria-label="Person">Choose a person</PickerButton></div>
          <div className="w-52"><PickerButton aria-label="Person, focused" {...FORCE}>Anna Woods</PickerButton></div>
        </Row>
        <Row label="Inline fields of the person card: frameless text, resting and focus ring">
          <div className="grow-text fit" data-value="Anna Woods"><textarea aria-label="Inline name" className="inline-input" rows={1} defaultValue="Anna Woods" spellCheck={false} /></div>
          <div className="grow-text fit" data-value="Anna Woods"><textarea aria-label="Inline name, focused" className="inline-input" rows={1} defaultValue="Anna Woods" spellCheck={false} {...FORCE} /></div>
          <div className="grow-text fit" data-value="born in"><textarea aria-label="Inline place, empty" className="inline-input" rows={1} placeholder="born in" spellCheck={false} /></div>
        </Row>
        <Row label="The page title field as the pages area draws it (the title is a heading: no line, no fill)">
          <div className="panel panel-still" style={{ position: 'relative', inset: 'auto', width: '100%', height: 'auto', animation: 'none', padding: 12, overflow: 'visible' }}>
            <div className="grow-text" data-value="Grandpa's war letters"><textarea aria-label="Page title" data-page-title="" className="inline-input font-serif text-2xl" rows={1} defaultValue="Grandpa's war letters" spellCheck={false} /></div>
            <div className="grow-text mt-3" data-value="Grandpa's war letters"><textarea aria-label="Page title, focused" data-page-title="" className="inline-input font-serif text-2xl" rows={1} defaultValue="Grandpa's war letters" spellCheck={false} {...FORCE} /></div>
          </div>
        </Row>
        <Row label="Checkbox and radio: native, one size; a row with its words; the drawn tick box">
          {/* A bare native box is only used inside a row with its words (CheckRow), and the row is the 44 px target. */}
          <span data-touch-exempt="" className="flex items-center gap-3">
            <Checkbox aria-label="Checked" defaultChecked />
            <Checkbox aria-label="Empty" />
            <Checkbox aria-label="Disabled" disabled />
            <Checkbox aria-label="Focused" {...FORCE} />
            <Radio aria-label="Radio on" name="g" defaultChecked />
            <Radio aria-label="Radio off" name="g" />
          </span>
          <CheckRow label="Hide living relatives" description="They are not in the file." defaultChecked className="w-64" />
          <CheckRow kind="radio" name="g2" label="On one sheet" className="w-48" />
          <span className="flex items-center gap-2"><CheckMark checked /><CheckMark checked={false} /><CheckMark checked muted /></span>
        </Row>
        <Row label="Bare switch: on, off, disabled (its touch area is drawn past its edge)">
          <span data-touch-exempt="" className="flex items-center gap-3"><Switch aria-label="On" checked onChange={() => {}} />
          <Switch aria-label="Off" checked={false} onChange={() => {}} />
          <Switch aria-label="Disabled" checked disabled onChange={() => {}} /></span>
        </Row>
        <Row label="Switch: on, off, disabled">
          <div className="w-72"><SwitchRow title="Show dates" description="On the cards." checked={on} onChange={setOn} /></div>
          <div className="w-72"><SwitchRow title="Show photos" checked={false} onChange={() => {}} disabled /></div>
        </Row>
      </Block>

      <Block title="Segmented, Tabs and choice cards: pick one">
        <Row label="Segmented: text, icon only, disabled option, a long label in a scrolling strip, focus ring">
          <Segmented label="View" value={seg} onChange={setSeg} options={[{ value: 'a', label: 'Tree' }, { value: 'b', label: 'Map' }, { value: 'c', label: 'Chronicle' }]} />
          <Segmented label="Layout" iconOnly value={seg} onChange={setSeg} options={[{ value: 'a', label: 'Tree', title: 'Tree', icon: <Network /> }, { value: 'b', label: 'List', title: 'List', icon: <List /> }]} />
          <Segmented label="Sex" value="m" onChange={() => {}} options={[{ value: 'm', label: 'Man' }, { value: 'f', label: 'Woman' }, { value: 'x', label: 'Unknown', disabled: true }]} />
          <div className="w-60"><Segmented label="Way" value="a" onChange={() => {}} options={[{ value: 'a', label: 'Looks after (the first one is the carer)' }, { value: 'b', label: 'Is looked after by' }]} /></div>
        </Row>
        <Row label="Tabs: one tab on; the same pill as Segmented">
          <div className="w-80 max-w-full">
            <Tabs value={seg} onValueChange={setSeg}>
              <TabsList><TabsTrigger value="a">Details</TabsTrigger><TabsTrigger value="b">Family</TabsTrigger><TabsTrigger value="c">Photos</TabsTrigger></TabsList>
              <TabsContent value="a" className="text-sm text-ink-soft">Details tab</TabsContent>
            </Tabs>
          </div>
        </Row>
        <Row label="Choice cards: one on, resting, danger, with extra line">
          <div className="w-full max-w-xl"><ChoiceGroup label="Date format" value={card} onChange={setCard} columns={2}>
            <ChoiceCard value="a" title="Automatic" description="By the language of the interface" />
            <ChoiceCard value="b" title="23.08.1970" description="Day first, dots" />
            <ChoiceCard value="c" title="Replace everything" description="The current tree is deleted" danger />
            <ChoiceCard value="d" title="Written out" description="23 August 1970"><span className="text-xs text-ink-faint">Long form</span></ChoiceCard>
          </ChoiceGroup></div>
        </Row>
        <Row label="Empty state: a plain line, a line with advice, centred with an icon and a button">
          <EmptyState title="No places yet." />
          <EmptyState title="No archives yet." description="Add the archive where a source is kept." />
          <div className="w-72 rounded-lg border border-border"><EmptyState align="center" icon={<List />} title="Nobody found." action={<Button size="sm" variant="secondary">Clear the search</Button>} /></div>
        </Row>
        <Row label="Disclosure: closed, open, section level">
          <div className="w-72"><Disclosure title="For experts: choose the model yourself"><p className="mt-1 text-xs text-ink-soft">Most people leave this alone.</p></Disclosure></div>
          <div className="w-72"><Disclosure defaultOpen level="section" title="External agents"><p className="mt-1 text-xs text-ink-soft">Addresses for connecting.</p></Disclosure></div>
        </Row>
      </Block>

      <Block title="Actions: one icon and one name per action (components/ui/actions.ts)">
        <Row label="IconButton action=… : every action of the registry">
          {ACTION_NAMES.map((a) => <IconButton key={a} action={a} data-gallery-action={a} />)}
        </Row>
        <Row label="ActionButton: the icon leads, the words follow; Save, Cancel and Done are words">
          <ActionButton action="undo" />
          <ActionButton action="redo" />
          <ActionButton action="delete" variant="danger" size="sm">Delete the story</ActionButton>
          <ActionButton action="add" variant="dashed" size="sm">Add a fact</ActionButton>
          <ActionButton action="print" variant="secondary" size="sm" />
          <ActionButton action="cancel" variant="secondary" size="sm" />
          <ActionButton action="save" variant="primary" size="sm" />
        </Row>
        <Row label="ActionIcon inside other things; Kbd">
          <span className="inline-flex items-center gap-1 text-sm"><ActionIcon action="history" size="sm" /> History</span>
          <span className="inline-flex items-center gap-1 text-sm"><ActionIcon action="warning" size="sm" className="text-[#8a5412]" /> {ACTIONS.warning.label}</span>
          <Kbd keys="mod+Z" /> <Kbd keys="mod+shift+Z" />
        </Row>
      </Block>

      <Block title="Close: the one CloseButton">
        <Row label="corner (dialog, panel, popover, banner, toast): close, dismiss, with context; focused">
          <CloseButton />
          <CloseButton action="dismiss" />
          <CloseButton label="Close the legend" />
          <CloseButton {...FORCE} label="Close (focused)" />
        </Row>
        <Row label="inline (chip, field): remove, clear">
          <Chip onRemove={() => {}} removeLabel="Remove: Anna">Anna</Chip>
          <span data-touch-exempt="an inline clear sits inside a 44 px field" className="inline-flex items-center gap-1 rounded-control border border-input px-2 text-sm">1931 <CloseButton size="inline" action="clear" label="Clear the date" /></span>
        </Row>
      </Block>

      <Block title="Panel, Menu, ConfirmDialog">
        <Row label="Panel (card variant): header with title, subtitle, actions and the X; Escape or the X closes it">
          {panel ? (
            <Panel variant="card" label="History" onClose={() => setPanel(false)} className="relative w-80 max-w-full" data-gallery-panel>
              <PanelHeader title="History" subtitle="Today" actions={<><IconButton action="undo" /><IconButton action="redo" disabled /></>} onClose={() => setPanel(false)} />
              <PanelBody className="text-sm">Anna Petrova: birth date changed.</PanelBody>
              <PanelFooter><Button size="sm" variant="secondary">Close all</Button></PanelFooter>
            </Panel>
          ) : <Button size="sm" variant="secondary" data-gallery-reopen onClick={() => setPanel(true)}>Show the panel again</Button>}
        </Row>
        <Row label="Menu: items lead with the action's icon, shortcuts at the end, a destructive item is red">
          <Menu>
            <MenuTrigger asChild><IconButton action="more" data-gallery-menu /></MenuTrigger>
            <MenuContent>
              <MenuLabel>Anna Petrova</MenuLabel>
              <MenuItem action="print">Print or save as PDF</MenuItem>
              <MenuItem action="history">Change history</MenuItem>
              <MenuItem action="undo" keys="mod+Z" />
              <MenuSeparator />
              <MenuItem action="delete">Delete person</MenuItem>
            </MenuContent>
          </Menu>
        </Row>
        <Row label="ConfirmDialog (AlertDialog): Cancel and Escape say no">
          <Button size="sm" variant="secondary" data-gallery-confirm onClick={() => setAsking(true)}>Ask</Button>
          <span className="text-xs text-ink-soft" data-gallery-answer>{answer}</span>
          <ConfirmDialog open={asking} title="Delete this photo?" note="You can undo it in History." action="Delete" cancel="Cancel" onAnswer={(yes) => { setAsking(false); setAnswer(yes ? 'yes' : 'no') }} />
        </Row>
      </Block>

      <Block title="Tabs-like toggles (kit buttons)">
        <Row label="a pair of bar buttons, one on">
          <Button variant="bar" on={tab === 'a'} aria-pressed={tab === 'a'} onClick={() => setTab('a')}>Tree</Button>
          <Button variant="bar" on={tab === 'b'} aria-pressed={tab === 'b'} onClick={() => setTab('b')}>Map</Button>
        </Row>
      </Block>
    </main>
  )
}
