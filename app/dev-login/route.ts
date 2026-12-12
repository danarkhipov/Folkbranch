import { notFound } from 'next/navigation'
import { headers } from 'next/headers'
import { getAuth } from '@/lib/auth'
import { devLoginOwner, safeNext } from '@/lib/dev-login'

export const dynamic = 'force-dynamic'

/**
 * Developer sign-in: the owner of a test archive, with no link, on this computer only. Anything else is the app's own 404,
 * the very response a page that is not there gives. The gates are in lib/dev-login.ts and are listed in SECURITY.md.
 */
export async function GET(req: Request) {
  const h = await headers()
  const ownerId = devLoginOwner(h)
  if (!ownerId) notFound()
  // A relative Location keeps the browser on the address it used: the cookie belongs to that host.
  const out = new Response(null, { status: 302, headers: { location: safeNext(new URL(req.url).searchParams.get('next')), 'cache-control': 'no-store' } })
  // Already signed in as this owner: go on, and make no second session.
  const current = await getAuth().api.getSession({ headers: h }).catch(() => null)
  if (current?.user.id === ownerId) return out
  // The real session, made by the same code that signs in an invited person.
  const signed = await getAuth().api.devSession({ headers: h, asResponse: true }).catch(() => null)
  if (!signed?.ok) notFound()
  for (const c of signed.headers.getSetCookie()) out.headers.append('set-cookie', c)
  return out
}

// Other methods are not served either, and say the same thing.
const missing = () => notFound()
export const HEAD = missing, POST = missing, PUT = missing, PATCH = missing, DELETE = missing, OPTIONS = missing
