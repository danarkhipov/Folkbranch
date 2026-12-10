'use client'
// The kit gallery (app/dev/kit): every kit component in every variant, size and state, light theme. Not part of the product:
// the route answers 404 in a production build unless KIT_GALLERY=1. tests/ui/kit-gallery.mjs measures what is drawn here.
// `data-force-focus` draws the real focus ring on an element without moving focus, so the focused look sits next to the resting one.
import { useState, type ReactNode } from 'react'
import { Download, Plus, Trash2, Pencil, MoreHorizontal, History, Star } from 'lucide-react'
import { Button, type ButtonSize, type ButtonVariant } from '@/components/ui/button'
import { IconButton, DialogControl } from '@/components/ui/icon-button'
import { Chip } from '@/components/ui/chip'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Select } from '@/components/ui/select'
import { SwitchRow } from '@/components/ui/switch'
import { Field } from '@/components/ui/field'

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
  const [tab, setTab] = useState('a')
  const [on, setOn] = useState(true)
  const [pick, setPick] = useState('x')
  const [sel, setSel] = useState(true)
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
        <Row label="Textarea (kit): resting, focus ring">
          <Textarea aria-label="Note" rows={2} defaultValue="A short note." className="max-w-64" />
          <Textarea aria-label="Note, focused" rows={2} defaultValue="A short note." className="max-w-64" {...FORCE} />
        </Row>
        <Row label="Select: field, small, quiet; focus ring">
          <div className="w-44"><Select aria-label="Role" value={pick} onChange={setPick} options={[{ value: 'x', label: 'Can edit' }, { value: 'y', label: 'Can read' }]} /></div>
          <div className="w-36"><Select look="small" aria-label="Role, small" value={pick} onChange={setPick} options={[{ value: 'x', label: 'Can edit' }, { value: 'y', label: 'Can read' }]} /></div>
          <Select look="quiet" aria-label="Role, quiet" value={pick} onChange={setPick} options={[{ value: 'x', label: 'Can edit' }, { value: 'y', label: 'Can read' }]} />
          <div className="w-44"><Select aria-label="Role, focused" value={pick} onChange={setPick} data-force-focus="" options={[{ value: 'x', label: 'Can edit' }, { value: 'y', label: 'Can read' }]} /></div>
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
        <Row label="Switch: on, off, disabled">
          <div className="w-72"><SwitchRow title="Show dates" description="On the cards." checked={on} onChange={setOn} /></div>
          <div className="w-72"><SwitchRow title="Show photos" checked={false} onChange={() => {}} disabled /></div>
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
