import { createHash, randomBytes } from 'node:crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { FIRST_OPEN_JS, PROGRESS_JS } from '@/components/ui/loader-progress'
import { contentPolicy } from '@/lib/content-policy'
import { devLoginOwner } from '@/lib/dev-login'
import { signInMethods } from '@/lib/sign-in-methods'
import { updateUrl } from '@/lib/site-version'

/** The app's own scripts written into a page are the same every time: named by their hash, they need no number. */
const HASHES = [PROGRESS_JS, FIRST_OPEN_JS].map((script) => `sha256-${createHash('sha256').update(script).digest('base64')}`)
const updateOrigin = () => { try { return updateUrl() ? new URL(updateUrl()).origin : '' } catch { return '' } }
/** Telegram's button is allowed only where that way of signing in is on. An archive that cannot be read has it off. */
const telegramOn = () => { try { return !!signInMethods().telegram } catch { return false } }

/**
 * Every page gets the browser's rule with a number of its own (lib/content-policy.ts): Next puts that number on its
 * scripts, so those run and no others. The rule travels in the request too, which is where Next reads the number.
 */
export function proxy(req: NextRequest) {
  const policy = contentPolicy({ nonce: randomBytes(16).toString('base64'), hashes: HASHES, telegram: telegramOn(), dev: process.env.NODE_ENV !== 'production', updateOrigin: updateOrigin() })
  const headers = new Headers(req.headers)
  headers.set('content-security-policy', policy)
  // Developer sign-in answers a refusal with the app's own 404 page. A route handler cannot render that page (notFound()
  // there gives an empty body), so a refused /dev-login is rewritten to a path that is not there. The route checks every
  // gate again.
  const res = req.nextUrl.pathname === '/dev-login' && !devLoginOwner(req.headers)
    ? NextResponse.rewrite(new URL('/no-such-page', req.url), { request: { headers } })
    : NextResponse.next({ request: { headers } })
  res.headers.set('Content-Security-Policy', policy)
  return res
}

/** Pages: not the API, not the build's files, not a file by its ending. A link's secret may hold any other dot. */
export const config = { matcher: '/((?!api/|_next/|.*\\.(?:css|js|mjs|json|txt|html|png|jpe?g|webp|svg|ico|gif|woff2?|ttf|otf|wasm|gz|map|webmanifest)$).*)' }
