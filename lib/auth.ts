import { announceChange } from './live'
import { LANG_ENUM } from './languages'
import { randomBytes } from 'node:crypto'
import { betterAuth, type BetterAuthPlugin } from 'better-auth'
import { drizzleAdapter } from '@better-auth/drizzle-adapter'
import { APIError, createAuthEndpoint, createAuthMiddleware, getOAuthState, sessionMiddleware } from 'better-auth/api'
import { setSessionCookie } from 'better-auth/cookies'
import { emailOTP, genericOAuth } from 'better-auth/plugins'
import { yandex as yandexProvider } from 'better-auth/plugins/generic-oauth'
import { nextCookies } from 'better-auth/next-js'
import { and, eq, isNull } from 'drizzle-orm'
import { z } from 'zod'
import { createAttempts } from './attempts'
import { addressHeaders, clientAddress } from './client-address'
import { getDb, schema } from './db'
import { devLoginOwner, devLoginSetupRefusal } from './dev-login'
import { archiveEpoch, tell } from './ops/app-config'
import { cleanText } from './ops/clean-text'
import { findInvite, findOwnerId, hasUsers, isRecoveryToken, setSetting } from './ops/settings'
import { loadDemo } from './demo'
import { demoOn, demoSecretMatches } from './demo-mode'
import { applyOwnerEmail } from './owner-email'
import { publicOrigins, publicUrl } from './public-url'
import { serverSecret } from './server-secret'
import { setupCodeMatches } from './setup-code'
import { methodConfig, methodsVersion, sendCode } from './sign-in-methods'
import { checkTelegram } from './telegram-login'

export { signInMethods } from './sign-in-methods'

/** The Telegram user behind what the sign-in button handed over, checked against the bot's token. */
function telegramId(data: Record<string, unknown>) {
  const bot = methodConfig('telegram')
  const id = bot ? checkTelegram(data, bot.botToken) : null
  if (!id) throw new APIError('BAD_REQUEST', { message: 'telegram check failed' })
  return id
}
const telegramData = z.record(z.string(), z.union([z.string(), z.number()]))

/** Passwordless entry: first-run setup and one-time invitation links. */
const familyAccess = () =>
  ({
    id: 'family-access',
    endpoints: {
      setup: createAuthEndpoint('/family/setup', {
        method: 'POST',
        body: z.object({
          name: z.string().min(1),
          familyName: z.string().min(1),
          language: z.enum(LANG_ENUM),
          demo: z.boolean().optional(),
          code: z.string().optional(),
        }),
      }, async (ctx) => {
        if (hasUsers()) throw new APIError('FORBIDDEN', { message: 'already set up' })
        // On a public host, SETUP_TOKEN stops a stranger from claiming the empty instance.
        if (!setupCodeMatches(ctx.body.code)) throw new APIError('FORBIDDEN', { message: tell('The setup code did not match') })
        const { name, familyName } = cleanText({ name: ctx.body.name, familyName: ctx.body.familyName })
        const u = await createFamilyUser(ctx, name, 'owner', null)
        setSetting('familyName', familyName)
        setSetting('language', ctx.body.language)
        applyOwnerEmail()
        if (ctx.body.demo) await loadDemo(u.id, name, ctx.body.language)
        // The first sync/config read would otherwise write the epoch and invalidate the graph just sent to the page.
        archiveEpoch()
        return ctx.json({ ok: true })
      }),
      accept: createAuthEndpoint('/family/accept', {
        method: 'POST',
        body: z.object({ token: z.string() }),
      }, async (ctx) => {
        if (isRecoveryToken(ctx.body.token)) {
          const owner = await ctx.context.internalAdapter.findUserById(findOwnerId() ?? '')
          if (!owner) throw new APIError('BAD_REQUEST', { message: 'invalid invite' })
          const session = await ctx.context.internalAdapter.createSession(owner.id)
          await setSessionCookie(ctx, { session, user: owner })
          return ctx.json({ ok: true })
        }
        const invite = findInvite(ctx.body.token)
        if (!invite) throw new APIError('BAD_REQUEST', { message: 'invalid invite' })
        const db = getDb()
        // Burn the link first, so a concurrent request cannot use it twice.
        const burned = db.update(schema.invites).set({ usedAt: new Date() }).where(and(eq(schema.invites.id, invite.id), isNull(schema.invites.usedAt))).run()
        if (!burned.changes) throw new APIError('BAD_REQUEST', { message: 'invalid invite' })
        announceChange('access')
        if (invite.userId) {
          const existing = await ctx.context.internalAdapter.findUserById(invite.userId)
          if (!existing) throw new APIError('BAD_REQUEST', { message: 'invalid invite' })
          const session = await ctx.context.internalAdapter.createSession(existing.id)
          await setSessionCookie(ctx, { session, user: existing })
        } else {
          await createFamilyUser(ctx, invite.name, invite.role, invite.personId)
        }
        return ctx.json({ ok: true })
      }),
      // Telegram's button gives no code to exchange, only signed data, so it gets its own two doors.
      telegram: createAuthEndpoint('/family/telegram', { method: 'POST', body: telegramData }, async (ctx) => {
        const found = await ctx.context.internalAdapter.findAccountOwnerByKey({ providerId: 'telegram', accountId: telegramId(ctx.body) })
        if (found?.kind !== 'owned') throw new APIError('FORBIDDEN', { message: 'not linked' })
        const session = await ctx.context.internalAdapter.createSession(found.user.id)
        await setSessionCookie(ctx, { session, user: found.user })
        return ctx.json({ ok: true })
      }),
      telegramLink: createAuthEndpoint('/family/telegram/link', { method: 'POST', body: telegramData, use: [sessionMiddleware] }, async (ctx) => {
        const accountId = telegramId(ctx.body)
        const userId = ctx.context.session.user.id
        const found = await ctx.context.internalAdapter.findAccountOwnerByKey({ providerId: 'telegram', accountId })
        if (found?.kind === 'owned' && found.user.id !== userId) throw new APIError('CONFLICT', { message: 'linked to someone else' })
        if (!found) await ctx.context.internalAdapter.linkAccount({ userId, providerId: 'telegram', accountId })
        return ctx.json({ ok: true })
      }),
      // The demo router's door: a signed-in session for the demo owner, for whoever holds the router's secret. Shut at /api/auth.
      demoSession: createAuthEndpoint('/family/demo-session', { method: 'POST' }, async (ctx) => {
        if (!demoOn() || !demoSecretMatches(ctx.headers?.get('x-demo-secret'))) throw new APIError('NOT_FOUND', { message: 'not found' })
        const owner = await ctx.context.internalAdapter.findUserById(findOwnerId() ?? '')
        if (!owner) throw new APIError('SERVICE_UNAVAILABLE', { message: 'not ready' })
        const session = await ctx.context.internalAdapter.createSession(owner.id)
        await setSessionCookie(ctx, { session, user: owner })
        return ctx.json({ ok: true })
      }),
      // The door behind /dev-login (app/dev-login/route.ts): the real session for the owner of a test archive, on this computer only.
      // Every gate is checked here again, and the HTTP router never serves this path (app/api/auth/[...all]/route.ts).
      devSession: createAuthEndpoint('/family/dev-session', { method: 'GET' }, async (ctx) => {
        const ownerId = ctx.headers ? devLoginOwner(ctx.headers) : null
        const owner = ownerId ? await ctx.context.internalAdapter.findUserById(ownerId) : null
        if (!owner) throw new APIError('NOT_FOUND', { message: 'not found' })
        const session = await ctx.context.internalAdapter.createSession(owner.id)
        await setSessionCookie(ctx, { session, user: owner })
        return ctx.json({ ok: true })
      }),
    },
  }) satisfies BetterAuthPlugin

// Codes by mail are counted for the e-mail address too, whoever asks and from wherever: what the letters and the
// guesses cost one person stays bounded where no caller's address is known.
const QUARTER = 15 * 60 * 1000
const codesSent = createAttempts({ max: 5, windowMs: QUARTER })
const codesTried = createAttempts({ max: 10, windowMs: QUARTER })

const codesPerEmail = () =>
  ({
    id: 'codes-per-email',
    hooks: {
      before: [{
        matcher: (ctx) => !!ctx.path?.includes('email-otp'),
        handler: createAuthMiddleware(async (ctx) => {
          const email = ctx.body?.email ?? ctx.body?.newEmail
          if (typeof email !== 'string') return
          const counted = /send-verification-otp|request-|forget-password/.test(ctx.path) ? codesSent : codesTried
          const key = email.trim().toLowerCase()
          if (counted.full(key)) throw new APIError('TOO_MANY_REQUESTS', { message: 'too many tries' })
          counted.add(key)
        }),
      }],
    },
  }) satisfies BetterAuthPlugin

// Where no caller's address can be believed, everyone shares one count. It is kept this many times higher, so that one
// person cannot shut the others out; it still bounds a flood.
const SHARED = 20
type Rule = { window: number; max: number }

/** The limits by the caller's address, where there is one. The last line covers every other path. */
function limits(believed: string[]) {
  const rule = (path: string, own?: Rule) => [path, (req: Request, standard: Rule) => {
    const { window, max } = own ?? standard
    return { window, max: clientAddress(req.headers, believed) ? max : max * SHARED }
  }] as const
  // Codes by mail and Telegram are worth guessing at, so they are slowed down hard.
  return Object.fromEntries([
    rule('/email-otp/send-verification-otp', { window: 60, max: 3 }),
    rule('/email-otp/request-email-change', { window: 60, max: 3 }),
    rule('/sign-in/email-otp', { window: 60, max: 5 }),
    rule('/email-otp/change-email', { window: 60, max: 5 }),
    rule('/family/telegram', { window: 60, max: 10 }),
    rule('/**'),
  ])
}

async function createFamilyUser(ctx: any, name: string, role: string, personId: string | null) {
  // Better Auth requires an email; invited relatives may not have one.
  const email = `${randomBytes(9).toString('hex')}@invite.invalid`
  const created = await ctx.context.internalAdapter.createUser({ name, email, emailVerified: false, role, personId })
  const session = await ctx.context.internalAdapter.createSession(created.id)
  await setSessionCookie(ctx, { session, user: created })
  return created
}

function build() {
  applyOwnerEmail()
  const google = methodConfig('google'), yandex = methodConfig('yandex'), vk = methodConfig('vk'), mail = methodConfig('email')
  // Yandex is served through the same doors as Google and VK: /sign-in/social and /callback/yandex.
  const oauth = yandex
    ? [genericOAuth({ config: [yandexProvider({ clientId: yandex.clientId, clientSecret: yandex.clientSecret, scopes: ['login:info', 'login:email'], disableSignUp: true })] })]
    : []
  // A code by mail signs in only someone whose address is already on their account; they add it themselves.
  const byMail = mail
    ? [emailOTP({
        disableSignUp: true,
        expiresIn: 600,
        allowedAttempts: 5,
        storeOTP: 'hashed',
        changeEmail: { enabled: true },
        sendVerificationOTP: ({ email, otp, type }) => sendCode(email, otp, type === 'sign-in' ? 'sign-in' : 'confirm'),
      })]
    : []
  const believed = addressHeaders()
  return betterAuth({
    secret: serverSecret(),
    baseURL: publicUrl(),
    trustedOrigins: publicOrigins(),
    // Only a header the proxy in front writes names the caller (lib/client-address.ts).
    // Developer sign-in on 127.0.0.1: browsers share cookies between ports, so a dev copy gets a name of its own (port included).
    advanced: { ipAddress: { ipAddressHeaders: believed }, ...(devLoginSetupRefusal() === null ? { cookiePrefix: `folkbranch-dev-${new URL(publicUrl()).port || 'x'}` } : {}) },
    database: drizzleAdapter(getDb(), { provider: 'sqlite', schema }),
    // Stays alive while in use; a lost phone stops working after three months without it.
    session: { expiresIn: 90 * 24 * 3600, updateAge: 24 * 3600 },
    // Invited relatives have no real email, so Google, Yandex or VK is linked from a signed-in session.
    // What a sign-in service hands over is stored sealed. Tokens written before 1.13 are still read as they are (better-auth tells them apart).
    account: { encryptOAuthTokens: true, accountLinking: { enabled: true, allowDifferentEmails: true, trustedProviders: ['yandex'] } },
    // Yandex supplies a stable ID but not a verified email. Only a signed-in relative
    // linking that ID from My account may create the binding, never an email match.
    databaseHooks: {
      account: {
        create: {
          async before(account) {
            if (account.providerId === 'yandex' && (await getOAuthState())?.link?.userId !== account.userId) return false
            return undefined
          },
        },
      },
    },
    user: {
      additionalFields: {
        role: { type: 'string', required: false, defaultValue: 'reader', input: false },
        personId: { type: 'string', required: false, input: false },
      },
    },
    // Accounts appear only through invitations. Every other way signs in people who already have one.
    socialProviders: {
      ...(google ? { google: { clientId: google.clientId, clientSecret: google.clientSecret, disableSignUp: true } } : {}),
      // VK ID gives no email to many people; the account is found by its VK id, so a stand-in will do.
      ...(vk ? { vk: { clientId: vk.clientId, clientSecret: vk.clientSecret, disableSignUp: true, mapProfileToUser: (p: any) => (p.user?.email ? {} : { email: `${p.user?.user_id}@vk.invalid` }) } } : {}),
    },
    rateLimit: { customRules: limits(believed) },
    plugins: [familyAccess(), codesPerEmail(), ...oauth, ...byMail, nextCookies()],
  })
}

// Built again when the owner switches a way of signing in on or off, with no restart.
const g = globalThis as unknown as { __familyAuth?: { version: number; auth: ReturnType<typeof build> } }
export function getAuth() {
  if (g.__familyAuth?.version !== methodsVersion()) g.__familyAuth = { version: methodsVersion(), auth: build() }
  return g.__familyAuth.auth
}
