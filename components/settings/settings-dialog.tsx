'use client'
import { may } from '@/lib/access/policy'
import { useDeferredValue, useRef, useState, type ComponentType } from 'react'
import { AudioLines, ChevronRight, Cpu, DatabaseBackup, DoorOpen, KeyRound, Lightbulb, Map as MapIcon, ScanFace, Shapes, Sparkles, ListChecks, Palette, SlidersHorizontal, UserRound, Users } from 'lucide-react'
import { AssistantIcon } from '../assistant-icon'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { useApp } from '@/lib/client'
import { cn } from '@/lib/utils'
import { frameUp } from '@/components/ui/window-swap'
import { Settled } from '@/components/ui/settled'
import { Account } from './account'
import { AccessPage } from './access'
import { Archive } from './archive'
import { Files } from './files'
import { LookSettings } from './look'
import { MapSettings } from './map'
import { FeatureGuide } from '../feature-guide'
import { CloudSpeech } from './cloud-speech'
import { CloudFaces } from './cloud-faces'
import { AiOverview } from './ai-overview'
import { AssistantAccess, AssistantSettings } from './assistant'
import { SetupGuide } from './setup-guide'
import { SignInMethods } from './sign-in-methods'
import { SmartSettings } from './smart'
import type { SignInMethods as Methods } from '@/lib/sign-in-methods'
import { TokensTab } from './tokens'
import { GenogramSettings } from './genogram'
import { Button } from '@/components/ui/button'
import { CloseButton } from '@/components/ui/icon-button'
import { ActionIcon } from '@/components/ui/action-button'

export type Section = 'ai' | 'speech' | 'faces' | 'tips' | 'setup' | 'account' | 'smart' | 'general' | 'people' | 'signin' | 'assistant' | 'agents' | 'data' | 'map' | 'genogram' | 'look'

/** Each screen says what it is for, so nobody has to work it out from the fields. */
const SECTIONS: Record<Section, [string, string, ComponentType<{ size?: number }>]> = {
  ai: ['AI', 'Usage, AI features, providers and the archive\'s MCP server.', Sparkles],
  speech: ['Speech recognition', 'One speech recognition provider for the whole archive: the owner connects and pays for it.', AudioLines],
  faces: ['Face recognition', 'One face recognition provider for the whole archive: the owner connects and pays for it.', ScanFace],
  tips: ['Features and tips', 'Everything the app can do, and what usually goes unnoticed.', Lightbulb],
  setup: ['Getting started', 'What is ready and what else you can connect. Anything optional can be skipped.', ListChecks],
  account: ['My account', 'How you relate to the archive and how you sign in.', UserRound],
  smart: ['Models on this device', 'Face and speech recognition right in the browser: nothing leaves it.', Cpu],
  general: ['General settings', 'The name of the archive and the language of the app. They change for everyone at once.', SlidersHorizontal],
  signin: ['Ways to sign in', 'How relatives sign in after the first link: Yandex ID, VK ID, Telegram, Google or a code by email.', DoorOpen],
  people: ['Users and access', 'Who can sign in and what they can do, and who only needs a view link.', Users],
  assistant: ['Assistant', 'A chat in the app: it answers questions about the family and makes changes once you confirm.', AssistantIcon],
  agents: ['MCP server and access keys', 'The archive is an MCP server: Claude, ChatGPT, Cursor and other clients connect with an access key.', KeyRound],
  data: ['Data and backups', 'Add people from a file, download data, make a copy of the archive.', DatabaseBackup],
  map: ['Map', 'History on the family map and dated entries.', MapIcon],
  look: ['Chart style', 'Lines, portraits and paper: how the chart looks for the whole family.', Palette],
  genogram: ['Genogram', 'Markers on cards and the chart: roles, events, health, losses. Your own markers, and which ones the family uses.', Shapes],
}

/** The pages that open from the AI screen. */
const AI_PAGES: Section[] = ['assistant', 'speech', 'faces', 'agents', 'smart']

export function SettingsDialog({ open, onOpenChange, familyName, providers, onText, initial, browserDemo = false }: { open: boolean; onOpenChange: (v: boolean) => void; familyName: string; providers: Methods; onText: () => void; initial?: Section; browserDemo?: boolean }) {
  const { t, me, archiveLang, canEdit } = useApp()
  // The deferred section may mount several frames after the dialog has replaced its stand-in.
  const [fromFrame, setFromFrame] = useState(frameUp)
  const filled = useDeferredValue(true, false)
  const isOwner = may(me, 'settings.edit')
  const [section, setSectionNow] = useState<Section>(browserDemo ? 'map' : initial ?? (isOwner ? 'setup' : 'account'))
  // On a phone the list and a section take turns on the screen; a row of tabs there hid most of the sections.
  const [inside, setInside] = useState(!!initial)
  const content = useRef<HTMLDivElement>(null)
  const setSection = (next: Section) => { if (browserDemo && next !== 'map' && next !== 'look') return; setFromFrame(false); setSectionNow(next); setInside(true) }
  const groups: [string, Section[]][] = browserDemo ? [['', ['map', 'look']]] : isOwner
    ? [['', ['setup', 'tips', 'account']], ['Main settings', ['general', 'people', 'signin', 'look', 'map', 'genogram', 'data', 'ai']]]
    : [['', ['account', 'tips', 'smart', ...(canEdit ? ['genogram' as const] : []), 'data']]]
  const [title, description] = SECTIONS[section]
  // For the owner the AI pages open from the AI screen: the list shows only "AI", and each page has a way back to it.
  const underAi = isOwner && AI_PAGES.includes(section)
  const current = underAi ? 'ai' : section
  const closeButton = <CloseButton onClick={() => onOpenChange(false)} />
  // The layout follows the dialog's own width, not the window's (container queries on "dialog"):
  // under 35rem the list and a section take turns; 35–45rem the list is a rail of icons; wider, icons with names.
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent ref={content} showCloseButton={false} size="4xl" flush
        className="settings-window @container/dialog flex h-[min(680px,calc(var(--app-h)-32px))] w-[calc(100%-2rem)] flex-col max-[480px]:h-[calc(var(--app-h)-16px)] max-[480px]:max-h-[calc(var(--app-h)-16px)] max-[480px]:w-[calc(100%-1rem)] max-[480px]:max-w-none"
        onEscapeKeyDown={(event) => {
          // Radix sees Escape before React key handlers. Cancel the focused editor first, or the last open one.
          const buttons = Array.from(content.current?.querySelectorAll<HTMLButtonElement>('[data-settings-cancel]') ?? [])
            .filter((button) => button.getClientRects().length > 0)
          // An inline form's close button is in its header, outside the nested HTML form.
          const target = event.target instanceof Element ? event.target : null
          const focused = target?.closest('[data-settings-form]') ?? target?.closest('form')
          const cancel = buttons.find((button) => focused?.contains(button)) ?? buttons.at(-1)
          if (cancel || event.repeat) event.preventDefault()
          if (!event.repeat) cancel?.click()
        }}>
        <DialogTitle className="sr-only">{t('Settings')}</DialogTitle>
        <div className="flex min-h-0 flex-1 flex-col @[35rem]/dialog:flex-row">
          <nav aria-label={t('Settings')} className={cn('flex shrink-0 flex-col gap-0.5 overflow-y-auto overscroll-contain p-2 @max-[35rem]/dialog:min-h-0 @max-[35rem]/dialog:flex-1 @[35rem]/dialog:w-14 @[35rem]/dialog:items-center @[35rem]/dialog:border-r @[35rem]/dialog:border-border @[35rem]/dialog:bg-muted/40 @[35rem]/dialog:px-2 @[45rem]/dialog:w-[230px] @[45rem]/dialog:items-stretch', inside && '@max-[35rem]/dialog:hidden')}>
            <div className="sticky -top-2 z-20 -mx-2 flex shrink-0 items-center justify-between gap-2 bg-background pr-2 pl-[18px] @[35rem]/dialog:hidden">
              <h2 className="font-serif text-lg font-medium">{t('Settings')}</h2>
              {closeButton}
            </div>
            <h2 className="hidden px-2 pt-1.5 pb-2 font-serif text-lg font-medium @[45rem]/dialog:block">{t('Settings')}</h2>
            {groups.map(([group, ids]) => (
              <div key={group} className={cn('flex flex-col gap-1 self-stretch', group && 'mt-4 border-t border-[#d9d0bd] pt-3.5 @[35rem]/dialog:mt-2.5 @[35rem]/dialog:pt-2.5', '@min-[35rem]/dialog:@max-[45rem]/dialog:items-center')}>
                {group && <div className="px-2.5 pb-1.5 font-serif text-sm font-semibold text-ink @min-[35rem]/dialog:@max-[45rem]/dialog:sr-only @[45rem]/dialog:truncate @[45rem]/dialog:px-2 @[45rem]/dialog:pb-1">{t(group)}</div>}
                {ids.map((id) => {
                  const Icon = SECTIONS[id][2]
                  const name = t(SECTIONS[id][0])
                  // On the rail the name is read out and shown on hover; beside the icon in the wide nav every name is one line, ending in an ellipsis when it is longer (the title holds the whole name), in the full-width list a long one takes two lines, never a cut word.
                  return (
                    <Button key={id} variant="ghost" title={name} className={cn('settings-item h-auto w-full justify-start whitespace-normal rounded-lg px-2.5 min-h-11 text-left font-normal text-sm @[35rem]/dialog:size-10 @[35rem]/dialog:min-h-0 @[35rem]/dialog:justify-center @[35rem]/dialog:px-0 @[45rem]/dialog:h-auto @[45rem]/dialog:min-h-8 @[45rem]/dialog:w-full @[45rem]/dialog:justify-start @[45rem]/dialog:gap-1.5 @[45rem]/dialog:px-2 @[45rem]/dialog:py-1.5', current === id ? 'on bg-muted font-medium text-ink' : 'text-[#5a5245] hover:bg-muted/60 hover:text-ink')} aria-current={current === id ? 'page' : undefined} onClick={() => setSection(id)}>
                      <span className="flex-none" aria-hidden><Icon size={15} /></span>
                      <span className="min-w-0 flex-1 line-clamp-2 @min-[35rem]/dialog:@max-[45rem]/dialog:sr-only @[45rem]/dialog:line-clamp-2">{name}</span>
                      <ChevronRight size={15} className="flex-none text-ink-faint @[35rem]/dialog:hidden" aria-hidden />
                    </Button>
                  )
                })}
              </div>
            ))}
          </nav>
          <section className={cn('flex min-h-0 min-w-0 flex-1 flex-col', !inside && '@max-[35rem]/dialog:hidden')}>
            <header className="flex shrink-0 items-center gap-2 border-b border-border bg-background py-1 pr-2 pl-4 @[35rem]/dialog:pl-5 @[45rem]/dialog:pl-6">
              <Button variant="ghost" data-settings-back className="-ml-1 h-auto min-h-10 shrink-0 gap-0.5 px-2 font-normal text-ink-soft hover:bg-transparent hover:text-ink @[35rem]/dialog:hidden" onClick={() => {
                setInside(false)
                requestAnimationFrame(() => content.current?.querySelector<HTMLButtonElement>('nav [aria-current="page"]')?.focus())
              }}><ActionIcon action="back" size={16} className="rtl:-scale-x-100" /> <span className="@max-[22rem]/dialog:sr-only">{t('Settings')}</span></Button>
              <h2 className="min-w-0 flex-1 font-serif text-lg font-medium leading-tight wrap-break-word">{t(title)}</h2>
              {closeButton}
            </header>
            {/* Controls inside size their grids by the width of this scroll area. */}
            <div key={section} data-settings-scroll className="@container [&_p]:max-w-[40em] min-h-0 min-w-0 overflow-y-auto overscroll-contain px-4 pt-3 after:block after:h-3 has-[[data-marker-actions]]:scroll-pb-14 @[35rem]/dialog:px-5 @[35rem]/dialog:pt-4 @[35rem]/dialog:after:h-4 @[45rem]/dialog:px-6">
              {underAi && <Button variant="link" tone="accent" className="-ml-1 mb-1 gap-0.5 no-underline" onClick={() => setSectionNow('ai')}><ActionIcon action="back" size={16} className="rtl:-scale-x-100" /> {t('AI')}</Button>}
              <DialogDescription className="mb-4 text-sm text-ink-soft @[35rem]/dialog:mb-5">{section === 'data' && !canEdit ? t('Where everything is kept, and what you can download.') : t(description)}</DialogDescription>
              {filled && <Settled fromFrame={fromFrame}>
              {section === 'ai' && isOwner && <AiOverview onGo={setSection} />}
              {section === 'setup' && isOwner && <SetupGuide onGo={setSection} />}
              {section === 'tips' && <FeatureGuide onGo={setSection} />}
              {section === 'account' && <Account providers={providers} />}
              {section === 'smart' && <SmartSettings />}
              {section === 'general' && isOwner && <Archive familyName={familyName} lang={archiveLang} />}
              {section === 'people' && isOwner && <AccessPage onGo={setSection} assistantAccess={AssistantAccess} />}
              {section === 'signin' && isOwner && <SignInMethods />}
              {section === 'speech' && isOwner && <CloudSpeech />}
              {section === 'faces' && isOwner && <CloudFaces />}
              {section === 'assistant' && isOwner && <AssistantSettings />}
              {section === 'agents' && isOwner && <TokensTab />}
              {section === 'map' && isOwner && <MapSettings />}
              {section === 'look' && isOwner && <LookSettings onOpen={() => onOpenChange(false)} />}
              {section === 'genogram' && canEdit && <GenogramSettings />}
              {section === 'data' && <Files onText={() => { onOpenChange(false); onText() }} />}
              </Settled>}
            </div>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  )
}
