import { NextResponse, type NextRequest } from 'next/server'
import { devLoginOwner } from '@/lib/dev-login'

/**
 * Developer sign-in answers a refusal with the app's own 404 page. A route handler cannot render that page (notFound() there
 * gives an empty body), so a refused /dev-login is rewritten here to a path that is not there. The route checks every gate again.
 */
export function proxy(req: NextRequest) {
  if (devLoginOwner(req.headers)) return NextResponse.next()
  return NextResponse.rewrite(new URL('/no-such-page', req.url))
}

export const config = { matcher: '/dev-login' }
