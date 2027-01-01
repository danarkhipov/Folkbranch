import { randomUUID } from 'node:crypto'
import { headers } from 'next/headers'
import { z } from 'zod'
import { bodyRefusal, MAX_BODY } from '@/lib/api/body-limit'
import { clientAddress } from '@/lib/client-address'
import { fromOurPages } from '@/lib/same-origin'
import { langOfRequest, withViewerLang } from '@/lib/ops/app-config'
import { OpError } from '@/lib/ops/core'
import { openShare, SHARE_COOKIE } from '@/lib/ops/share'
import { publicUrl } from '@/lib/public-url'

export const dynamic = 'force-dynamic'

// Where no address can be believed, a browser is told apart by a short-lived cookie of its own, set for this door only.
const DEVICE_COOKIE = 'fb_try'
function caller(h: Headers) {
  const address = clientAddress(h)
  if (address) return { id: address }
  const kept = h.get('cookie')?.match(new RegExp(`(?:^|;\\s*)${DEVICE_COOKIE}=([\\w-]{36})(?:;|$)`))?.[1]
  const id = kept ?? randomUUID()
  return { id, cookie: `${DEVICE_COOKIE}=${id}; Path=/api/share; HttpOnly; SameSite=Lax; Max-Age=900` }
}

/** Opening is a button press, not the visit itself: a messenger's preview of the link gets nothing. */
export async function POST(req: Request) {
  const h = await headers()
  if (!fromOurPages(h)) return Response.json({ error: 'bad origin' }, { status: 403 })
  const big = bodyRefusal(h, MAX_BODY.share, 'too large')
  if (big) return big
  const who = caller(h)
  return withViewerLang(langOfRequest(h), async () => {
    try {
      const { token, password } = z.object({ token: z.string().max(100), password: z.string().max(200).optional() }).parse(await req.json())
      const { cookie, maxAge } = openShare(token, password, who.id)
      // Also when this one visit came over https to an install that is otherwise at home (a tunnel from `./folkbranch share`).
      const secure = publicUrl().startsWith('https') || h.get('x-forwarded-proto') === 'https' ? '; Secure' : ''
      return Response.json({ ok: true }, { headers: { 'Set-Cookie': `${SHARE_COOKIE}=${encodeURIComponent(cookie)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}` } })
    } catch (e) {
      if (e instanceof OpError) return Response.json({ error: e.message }, { status: e.status, headers: who.cookie ? { 'Set-Cookie': who.cookie } : {} })
      return Response.json({ error: 'bad request' }, { status: 400 })
    }
  })
}
