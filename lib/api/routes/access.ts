import { fullStatus, runFullBackup } from '@/lib/ops/offsite'
import { STATS_CONSENT } from '@/lib/release-flags'
import { DATE_FORMATS } from '@/lib/dates-format'
import { LANG_ENUM } from '@/lib/languages'
import { exportAiSettings, importAiSettings } from '@/lib/ops/ai-config'
import { z } from 'zod'
import { chooseModel, connectProvider, modelChoices, currentProvider, disconnectProvider, keyBalance, providerStatus, answerChoices } from '@/lib/agent/provider-key'
import { may } from '@/lib/access/policy'
import { OpError } from '@/lib/ops/core'
import { demoAiLeft, demoAiMessages, demoOn } from '@/lib/demo-mode'
import { acceptProposal, listProposals, myProposals, rejectProposal, removeProposalOp } from '@/lib/ops/proposals'
import * as settings from '@/lib/ops/settings'
import { createShare, listShares, revokeShare } from '@/lib/ops/share'
import { setupStatus } from '@/lib/ops/setup-status'
import { suggest } from '@/lib/ops/suggest'
import { updateStatus } from '@/lib/update-check'
import { rotateStatsId, setStats, statsStatus } from '@/lib/stats'
import { ERROR_CODES, markError, markUsed } from '@/lib/stats-marks'
import { applyUpdate, installKind, updateHow, updateRunning } from '@/lib/self-update'
import * as tokens from '@/lib/ops/tokens'
import { readAccessLog, setAssistantAccess } from '@/lib/ops/access-log'
import { accessOverview } from '@/lib/ops/access-overview'
import { type Route, role, route } from '../router'
import { backupNow, backupStatus } from '@/lib/ops/auto-backup'
import { addKey, listServices, removeKey, removeOwnProvider } from '@/lib/ai/services'
import { customModels, listCustom, saveCustom, testCustom } from '@/lib/ai/custom-providers'
import { usageReport } from '@/lib/ai/usage'
import { METHODS, methodsStatus, removeMethod, saveMethod } from '@/lib/sign-in-methods'

const method = (id: string) => z.enum(METHODS).parse(id)

export const accessRoutes: Route[] = [
  route('GET', 'proposals', 'draft.review', 'Drafts waiting for review (people only)', ({ actor }) => listProposals(actor)),
  route('GET', 'proposals/mine', 'draft.own', "This token's recent drafts", ({ actor }) => myProposals(actor)),
  route('POST', 'proposals/:id/accept', 'draft.review', 'Apply a draft', ({ actor, params }) => acceptProposal(actor, params.id)),
  route('POST', 'proposals/:id/reject', 'draft.review', 'Reject a draft', ({ actor, params }) => rejectProposal(actor, params.id)),
  route('DELETE', 'proposals/:id/ops/:index', 'draft.review', 'Drop one line of a draft', ({ actor, params }) => removeProposalOp(actor, params.id, Number(params.index))),

  route('POST', 'proposals/suggest', 'correction.suggest', 'A reader suggests a correction', async ({ actor, body }) => suggest(actor, await body())),

  route('GET', 'shares', 'link.manage', 'Links for viewing without an account', ({ actor }) => listShares(actor)),
  route('POST', 'shares', 'link.manage', 'Make a link for viewing', async ({ actor, body }) => createShare(actor, await body())),
  route('DELETE', 'shares/:id', 'link.manage', 'Close a link for viewing', ({ actor, params }) => revokeShare(actor, params.id)),

  route('GET', 'backups/full', 'server.manage', 'Full copy schedule', ({ actor }) => fullStatus(actor)),
  route('POST', 'backups/full', 'server.manage', 'Manage full copies', async ({ actor, body }) => {
    const input = z.object({ action: z.enum(['save', 'later', 'stop']), folder: z.string().max(4096).optional(), password: z.string().min(1).max(512).nullable().optional() }).parse(await body())
    return runFullBackup(actor, input.action, input.folder, input.password)
  }),
  route('GET', 'backups/status', 'server.manage', 'When the server last copied the database by itself', ({ actor }) => backupStatus(actor)),
  route('POST', 'backups/now', 'server.manage', 'Copy the database on the server now', ({ actor }) => backupNow(actor)),
  route('GET', 'setup/status', 'server.manage', 'What is set up and what is missing', ({ actor, req }) => setupStatus(actor, req.headers)),

  route('GET', 'update', 'server.manage', 'Whether a newer release exists, and how this install updates, for the owner', async ({ actor }) => {
    const status = await updateStatus(actor)
    return { ...status, how: status.latest ? updateHow(installKind(), status.latest) : null, updating: updateRunning() }
  }),
  route('POST', 'update', 'server.manage', 'Update now, where the install can do it by itself: a checked copy of the database first', ({ actor }) => applyUpdate(actor)),

  ...(STATS_CONSENT ? [
    route('GET', 'stats', 'server.manage', 'The owner’s choice about the daily summary, and the exact payload it would send', ({ actor }) => statsStatus(actor)),
    route('PUT', 'stats', 'server.manage', 'Switch the daily summary on or off', async ({ actor, body }) => setStats(actor, z.object({ on: z.boolean() }).parse(await body()).on)),
    route('POST', 'stats/new-id', 'server.manage', 'Make a new random id for counting', ({ actor }) => rotateStatsId(actor)),
    // What only the page can see: a section opened on the screen, or a screen that broke. Fixed words, nothing else.
    route('POST', 'stats/seen', 'app.use', 'Note for the daily summary that a section was opened or a screen broke', async ({ body }) => {
      const b = z.object({ used: z.enum(['genogram', 'map', 'print']).optional(), error: z.enum(ERROR_CODES).extract(['screen']).optional() }).strict().parse(await body())
      if (b.used) markUsed(b.used)
      if (b.error) markError(b.error)
    }),
  ] : []),

  route('GET', 'access', 'access.read', 'Everyone and everything that can get in, and what each sees and may do', ({ actor }) => accessOverview(actor)),
  route('GET', 'access/log', 'access.read', 'Who gave or took what access, and when', ({ actor }) => readAccessLog(actor)),

  route('GET', 'tokens', 'token.manage', 'API tokens', ({ actor }) => tokens.listTokens(actor)),
  route('POST', 'tokens', 'token.manage', 'Issue an API token; without expiresInDays it lasts 90 days, and null makes one with no expiry', async ({ actor, body }) => tokens.createToken(actor, z.object({ expiresInDays: z.number().int().min(1).max(3650).nullish(), name: z.string().trim().min(1).max(200), role: z.enum(['reader', 'editor']), review: z.boolean().default(true), trustBulk: z.boolean().default(false) }).parse(await body()))),
  route('PATCH', 'tokens/:id', 'token.manage', 'Let a token apply bulk edits at once, or not', async ({ actor, params, body }) => tokens.setTokenTrustBulk(actor, params.id, z.object({ trustBulk: z.boolean() }).parse(await body()).trustBulk)),
  route('DELETE', 'tokens/:id', 'token.manage', 'Revoke an API token', ({ actor, params }) => tokens.revokeToken(actor, params.id)),

  route('GET', 'settings', 'app.use', 'Archive settings', ({ actor }) => ({ familyName: settings.getSetting('familyName') ?? '', language: settings.getSetting('language') ?? 'ru', dateFormat: settings.archiveDateFormat(), myDateFormat: settings.personalDateFormat(actor.userId), assistantEnabled: settings.getSetting('assistantEnabled') === '1', assistantForReaders: settings.getSetting('assistantForReaders') === '1', assistantProvider: currentProvider()?.label ?? null, assistantModel: currentProvider()?.model ?? null })),
  route('PATCH', 'settings', 'settings.edit', 'Change archive settings', async ({ actor, body }) => {
    const b = z.object({ familyName: z.string().min(1), language: z.enum(LANG_ENUM), assistantEnabled: z.enum(['0', '1']), assistantForReaders: z.enum(['0', '1']), dateFormat: z.enum(DATE_FORMATS) }).partial().parse(await body())
    const { assistantEnabled: on, assistantForReaders: readers, ...rest } = b
    Object.entries(rest).forEach(([k, v]) => settings.setSetting(k, v!))
    setAssistantAccess(actor, { on: on && on === '1', readers: readers && readers === '1' })
  }),
  route('GET', 'invites', 'access.read', 'Open invitations', ({ actor }) => settings.listInvites(actor)),
  route('POST', 'invites', 'access.grant', 'Create an invitation', async ({ actor, body }) => settings.createInvite(actor, z.object({ name: z.string().min(1), role, personId: z.string().nullish(), userId: z.string().nullish() }).parse(await body()))),
  route('DELETE', 'invites/:id', 'access.grant', 'Revoke an invitation', ({ actor, params }) => settings.revokeInvite(actor, params.id)),
  route('GET', 'users', 'access.read', 'People with access', ({ actor }) => settings.listUsers(actor)),
  route('GET', 'sign-in-methods', 'server.manage', 'Ways into the archive besides an invitation', ({ actor }) => methodsStatus(actor)),
  route('PUT', 'sign-in-methods/:id', 'server.manage', 'Switch a way of signing in on, with its keys', async ({ actor, params, body }) => saveMethod(actor, method(params.id), await body())),
  route('DELETE', 'sign-in-methods/:id', 'server.manage', 'Switch a way of signing in off', ({ actor, params }) => removeMethod(actor, method(params.id))),
  route('GET', 'ai-settings', 'ai.manage', 'Everything chosen about the AI, as a file with no keys in it', ({ actor }) => exportAiSettings(actor)),
  route('PUT', 'ai-settings', 'ai.manage', 'Apply such a file: what can be applied is, and the rest is named', async ({ actor, body }) => importAiSettings(actor, await body())),
  route('GET', 'assistant/provider', 'ai.manage', 'Which AI provider is connected', ({ actor }) => providerStatus(actor)),
  route('GET', 'assistant/choices', 'app.use', 'Services and models the owner added, to pick one for an answer', ({ actor }) => (may(actor, 'ai.manage') ? answerChoices() : [])),
  route('GET', 'demo/ai', 'app.use', 'How many messages to the assistant this demo copy has left', () => { if (!demoOn()) throw new OpError(404, 'not found'); return { left: demoAiLeft(), limit: demoAiMessages() } }),
  route('GET', 'ai/usage', 'ai.manage', 'Who used which AI function this month, from real figures only', ({ actor }) => usageReport(actor)),
  route('GET', 'ai/keys', 'ai.manage', 'Keys to AI services, and which functions use each', ({ actor }) => listServices(actor)),
  route('PUT', 'ai/keys', 'ai.manage', 'Add a key to an AI service, checked with it first', async ({ actor, body }) => addKey(actor, await body())),
  route('DELETE', 'ai/keys/:service', 'ai.manage', 'Remove a key, and switch off what used it', ({ actor, params }) => removeKey(actor, params.service)),
  route('GET', 'ai/custom', 'ai.manage', 'AI providers the owner added by hand, without their keys', ({ actor }) => listCustom(actor)),
  route('PUT', 'ai/custom', 'ai.manage', 'Add an AI provider by its address, or change one; a changed address needs its key again', async ({ actor, body }) => saveCustom(actor, await body())),
  route('DELETE', 'ai/custom/:id', 'ai.manage', 'Remove such a provider and its key', ({ actor, params }) => { removeOwnProvider(actor, params.id); return listCustom(actor) }),
  route('POST', 'ai/custom/models', 'ai.manage', 'The models a provider lists, for the form', async ({ actor, body }) => customModels(actor, await body())),
  route('POST', 'ai/custom/test', 'ai.manage', 'One small request to a provider, and what it says in words', async ({ actor, body }) => testCustom(actor, await body())),
  route('GET', 'assistant/provider/balance', 'ai.manage', 'What is left on the key, where the provider says it', ({ actor }) => keyBalance(actor)),
  route('PUT', 'assistant/provider', 'ai.manage', 'Connect an AI provider with a key', async ({ actor, body }) => connectProvider(actor, await body())),
  route('GET', 'assistant/provider/models', 'ai.manage', 'Models the connected key can use, newest first, with what each can do', ({ actor }) => modelChoices(actor)),
  route('PATCH', 'assistant/provider', 'ai.manage', 'Choose another model', async ({ actor, body }) => chooseModel(actor, await body())),
  route('DELETE', 'assistant/provider', 'ai.manage', 'Remove the key set in the app', ({ actor }) => disconnectProvider(actor)),
  route('PATCH', 'users/:id', 'access.grant', 'Change a role', async ({ actor, params, body }) => settings.setUserRole(actor, params.id, z.object({ role }).parse(await body()).role)),
  route('PUT', 'users/:id/card', 'access.grant', 'Say which living person’s card is someone’s own, or that none is', async ({ actor, params, body }) => settings.setUserPerson(actor, params.id, z.object({ personId: z.string().max(40).nullable() }).parse(await body()).personId)),
  route('POST', 'users/:id/sign-out', 'access.signout', 'Sign someone out on all their devices', ({ actor, params }) => settings.signOutUser(actor, params.id)),
  route('DELETE', 'users/:id', 'access.remove', 'Remove access: the person can no longer sign in, their edits stay, their conversations with the AI assistant are deleted', ({ actor, params }) => settings.removeUser(actor, params.id)),
]
