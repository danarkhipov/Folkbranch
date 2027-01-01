// What a page may load, run and send to (Content-Security-Policy), in one place. proxy.ts gives it to every page with a
// number made for that one answer, so only scripts carrying it, or written by the app and named here by their hash, run:
// text of a person that slipped into a page as markup does nothing. next.config.ts gives the same rule without the
// number to everything else (files, the workers among them, answers of the API).
//
// Nothing on a page may load from or send to another site: not a picture written into a page, not a script.
// The exception is Telegram's sign-in
// button, which Telegram draws itself in a frame of its own, only where the owner turned that way of signing in on.

export interface PolicyOptions {
  /** The number of this one answer: scripts that carry it run. */
  nonce?: string
  /** Scripts of the app's own that are the same every time, by `sha256-…`. */
  hashes?: readonly string[]
  telegram?: boolean
  dev: boolean
  /** Where About's "Check for updates" asks, or empty. */
  updateOrigin?: string
}

export function contentPolicy({ nonce, hashes = [], telegram, dev, updateOrigin }: PolicyOptions) {
  const scripts = ["'self'", ...(nonce ? [`'nonce-${nonce}'`] : []), ...hashes.map((h) => `'${h}'`), "'wasm-unsafe-eval'", ...(telegram ? ['https://telegram.org'] : []), ...(dev ? ["'unsafe-eval'"] : [])]
  return [
    "default-src 'self'", `script-src ${scripts.join(' ')}`, `frame-src ${telegram ? 'https://oauth.telegram.org' : "'none'"}`, "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self' data:",
    // Model files, fetched only when someone asks for them: these addresses can send data in, and no code from them runs as a script.
    `connect-src 'self' https://unpkg.com https://cdn.jsdelivr.net https://huggingface.co https://*.hf.co https://hf-mirror.com${updateOrigin ? ` ${updateOrigin}` : ''}${dev ? ' ws:' : ''}`, "media-src 'self' blob:", "worker-src 'self' blob:", "frame-ancestors 'none'", "base-uri 'self'", "object-src 'none'", "form-action 'self'",
  ].join('; ')
}
