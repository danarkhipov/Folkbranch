// The app's own settings, access and screen: the assistant's alone.
import { z } from 'zod'
import { LANG_ENUM } from '../../languages'
import { Family } from '../../kinship'
import { CHART_SCOPES, type Role } from '../../types'
import { OpError } from '../core'
import { MARKER_CATEGORIES } from '../../genogram'
import { roleChange, roleWord } from '../../role-change'
import { DATE_FORMATS } from '../../dates-format'
import { archiveDateFormat, archiveLang, createInvite, getSetting, personalDateFormat, tell, listInvites, listUsers, revokeInvite, setSetting, setUserRole } from '../settings'
import { fullName, visiblePerson, lang } from './people-shown'
import { type ToolDef } from './types'
import { TOOL_GROUPS } from './groups'
import { id, ok, text } from './shapes'
import { EVENT_KINDS as MAP_KINDS } from '../../map/map-timeline'

const toModelSafeInvite = () => ({ created: true, note: 'The link is shown to the person in the chat. You do not have it.' })
const roleInput = z.enum(['owner', 'editor', 'reader'])

/** The app's own settings, access and screen, for the assistant: the table offers none of these to a token. */
export const APP_TOOLS: Omit<ToolDef, 'output'>[] = [
  { name: 'get_settings', access: 'app.use', description: "The archive's name and language, and how dates are shown: dateFormat is the archive's choice (auto follows each person's language), myDateFormat the person's own, null when they follow the archive. Tools always take and return ISO dates.", input: z.object({}),
    run: (a) => ({ familyName: getSetting('familyName') ?? '', language: archiveLang(), dateFormat: archiveDateFormat(), myDateFormat: personalDateFormat(a.userId) }) },
  { name: 'update_settings', access: 'settings.edit', description: "Rename the archive, change its language, or choose how dates are shown to everyone who has not chosen their own (dateFormat: auto, dmy-dot, dmy-slash, mdy-slash, iso, long). Stored dates stay ISO either way.", input: z.object({ familyName: z.string().min(1).max(120).optional(), language: z.enum(LANG_ENUM).optional(), dateFormat: z.enum(DATE_FORMATS).optional() }),
    describe: (_a, x) => [x.familyName && `${tell('Title_name')}: ${x.familyName}`, x.language && `${tell('Language')}: ${x.language}`, x.dateFormat && `${tell('Date format')}: ${x.dateFormat}`].filter(Boolean).join(', '),
    run: (_a, x) => {
      Object.entries(x).forEach(([k, v]) => setSetting(k, v as string))
      return { ok: true }
    } },
  { name: 'list_users', access: 'access.read', description: 'Who has access and with what role.', input: z.object({}), run: (a) => listUsers(a) },
  { name: 'set_user_role', access: 'access.grant', description: "Change someone's role. Not your own person's.", input: z.object({ id: z.string(), role: roleInput }),
    describe: (a, x) => { const u = listUsers(a).find((p) => p.id === x.id); return `${u?.name ?? x.id}: ${u ? `${roleWord(tell, u.role as Role)} → ` : ''}${roleWord(tell, x.role)}\n${roleChange(tell, (u?.role ?? 'reader') as Role, x.role)}` },
    run: (a, x) => {
      if (!listUsers(a).some((u) => u.id === x.id)) throw new OpError(404, 'no such user')
      setUserRole(a, x.id, x.role)
      return { ok: true }
    } },
  { name: 'list_invites', access: 'access.read', description: 'Invitations still open.', input: z.object({}), run: (a) => listInvites(a).map(({ id, name, role, expiresAt }) => ({ id, name, role, expiresAt })) },
  { name: 'create_invite', access: 'access.grant', description: 'Invite someone. The person sees the link in the chat; you never get it.', input: z.object({ name: z.string().min(1).max(120), role: roleInput.exclude(['owner']), personId: z.string().nullish() }),
    describe: (_a, x) => `${x.name}: ${x.role}`,
    run: (a, x) => ({ link: `/invite/${createInvite(a, x).token}` }), forModel: toModelSafeInvite },
  { name: 'revoke_invite', access: 'access.grant', description: 'Cancel an open invitation.', input: z.object({ id: z.string() }),
    describe: (a, x) => listInvites(a).find((i) => i.id === x.id)?.name ?? x.id,
    run: (a, x) => {
      revokeInvite(a, x.id)
      return { ok: true }
    } },
  { name: 'use_tools', access: 'app.use', description: `Load more tools for the next steps: ${Object.entries(TOOL_GROUPS).map(([g, v]) => `${g} (${v.about})`).join('; ')}.`, input: z.object({ groups: z.array(z.enum(Object.keys(TOOL_GROUPS) as [string, ...string[]])).min(1) }),
    run: (_a, x) => ({ loaded: x.groups }) },
  { name: 'set_plan', access: 'app.use', description: 'Show the person your plan as a checklist and keep it for yourself. Call it first for a task of more than two steps, and again with done marks as you go. `note` keeps what later steps need, such as ids.',
    input: z.object({ steps: z.array(z.object({ text: z.string().min(1).max(200), done: z.boolean().default(false) })).min(1).max(20), note: z.string().max(2000).optional() }),
    run: (_a, x) => x },
  { name: 'focus_person', access: 'app.use', description: 'Open a person on the chart for the one you are talking to.', input: z.object({ id: z.string() }),
    run: (a, x) => {
      const { p } = visiblePerson(a, x.id)
      return { id: p.id, name: fullName(p) }
    } },
  { name: 'show_branch', access: 'app.use', description: "Show on the chart only a person's ancestors, descendants, both (hourglass) or close family, or everyone again with scope all.", input: z.object({ id: z.string(), scope: z.enum(CHART_SCOPES) }),
    run: (a, x) => {
      const { p } = visiblePerson(a, x.id)
      return { id: p.id, name: fullName(p), scope: x.scope }
    } },
  { name: 'show_path', access: 'app.use', description: 'Light up on the chart how two people are connected.', input: z.object({ from: z.string(), to: z.string() }),
    run: (a, x) => {
      const { g } = visiblePerson(a, x.from)
      visiblePerson(a, x.to)
      const k = new Family(g).relation(x.from, x.to, lang())
      if (!k) throw new OpError(404, 'these two are not connected')
      return { path: k.path, relation: k.label }
    } },
  { name: 'set_chart_layers', access: 'app.use', description: 'Choose what the chart draws around each card, on this browser only: genogram markers, relationship lines, photos, years of life, birth years by row, kinship words, and which marker categories (ids from list_markers; custom for the archive\'s own) are left out. Only the given parts change; hiddenCategories replaces the list.',
    input: z.strictObject({ markers: z.boolean().optional(), ties: z.boolean().optional(), photos: z.boolean().optional(), dates: z.boolean().optional(), kinship: z.boolean().optional(), rowYears: z.boolean().optional(), hiddenCategories: z.array(z.string().max(60)).max(30).optional() }).refine((x) => Object.keys(x).length > 0, 'name at least one layer'),
    run: (_a, x) => {
      const known = new Set([...MARKER_CATEGORIES.map((c) => c.id), 'custom'])
      const bad = (x.hiddenCategories ?? []).find((c: string) => !known.has(c))
      if (bad) throw new OpError(400, `unknown marker category ${bad}: ${[...known].join(', ')}`)
      const { hiddenCategories, ...flags } = x
      return { ...flags, ...(hiddenCategories ? { hidden: [...new Set(hiddenCategories)] } : {}) }
    } },
  { name: 'set_map_layers', access: 'app.use', description: 'Choose what the map draws, on this browser only: faces of people, event marks, journey lines, whether each person shows their last move or all (routes), people who have died, chronicle words and shapes, and kinds of event left out (birth, union, move, work, death, other). Only the given parts change; hiddenKinds replaces the list.',
    input: z.strictObject({ people: z.boolean().optional(), events: z.boolean().optional(), trails: z.boolean().optional(), routes: z.enum(['recent', 'all']).optional(), departed: z.boolean().optional(), chronicle: z.boolean().optional(), hiddenKinds: z.array(z.enum(MAP_KINDS as [string, ...string[]])).max(6).optional() }).refine((x) => Object.keys(x).length > 0, 'name at least one layer'),
    run: (_a, x) => {
      const { hiddenKinds, ...flags } = x
      return { ...flags, ...(hiddenKinds ? { hidden: [...new Set(hiddenKinds)] } : {}) }
    } },
  { name: 'set_chart_direction', access: 'app.use', description: 'Draw the chart with elders at the bottom (rootsBelow true) or at the top. Applies to this browser only.', input: z.object({ rootsBelow: z.boolean() }),
    run: (_a, x) => ({ rootsBelow: x.rootsBelow }) },
]

export const answers: Record<string, z.ZodType> = {
  get_settings: z.object({ familyName: text, language: text, dateFormat: text, myDateFormat: text.nullable() }),
  update_settings: ok,
  list_users: z.array(z.object({ id, name: text, role: text })),
  set_user_role: ok,
  list_invites: z.array(z.object({ id, name: text, role: text })),
  create_invite: z.object({ link: text }),
  revoke_invite: ok,
  use_tools: z.object({ loaded: z.array(text) }),
  set_plan: z.object({ steps: z.array(z.object({ text, done: z.boolean() })), note: text.optional() }),
  focus_person: z.object({ id, name: text }),
  show_branch: z.object({ id, name: text, scope: text }),
  show_path: z.object({ path: z.array(id), relation: text }),
  set_chart_layers: z.object({ markers: z.boolean().optional(), ties: z.boolean().optional(), photos: z.boolean().optional(), dates: z.boolean().optional(), kinship: z.boolean().optional(), rowYears: z.boolean().optional(), hidden: z.array(text).optional() }),
  set_map_layers: z.object({ people: z.boolean().optional(), events: z.boolean().optional(), trails: z.boolean().optional(), routes: text.optional(), departed: z.boolean().optional(), chronicle: z.boolean().optional(), hidden: z.array(text).optional() }),
  set_chart_direction: z.object({ rootsBelow: z.boolean() }),
}
