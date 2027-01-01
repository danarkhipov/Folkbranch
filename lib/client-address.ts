// Who is calling, as far as that can be trusted. An address header counts only when the proxy in front of the app writes
// it over whatever the caller sent: on a port anyone can reach, every header is typed by the caller.
import { isIP } from 'node:net'
import { publicUrl } from './public-url'

type Env = Record<string, string | undefined>

/** The headers believed where the app runs, best first; none where no proxy is known to write one. */
export function addressHeaders(env: Env = process.env, url = publicUrl()): string[] {
  const chosen = env.TRUSTED_IP_HEADER?.trim().toLowerCase()
  if (chosen) return chosen === 'none' ? [] : [chosen]
  if (env.FLY_APP_NAME) return ['fly-client-ip']
  // Render's edge is Cloudflare, which refuses a caller's own copy of this one.
  if (env.RENDER) return ['cf-connecting-ip']
  if (env.RAILWAY_PROJECT_ID || env.RAILWAY_ENVIRONMENT_ID) return ['x-real-ip']
  // An https address means a proxy ends TLS in front of the app: the shipped Caddy, or one of your own.
  return url.startsWith('https://') ? ['x-real-ip', 'x-forwarded-for'] : []
}

/** The caller's address, or null when nothing here can be believed. */
export function clientAddress(headers: Headers, believed = addressHeaders()) {
  for (const name of believed) {
    const value = headers.get(name)?.trim()
    if (value && isIP(value)) return value.toLowerCase()
  }
  return null
}
