// How large a request may be, for every door, in one place. Asked before the body is read into memory.

const MB = 1024 * 1024

export const MAX_BODY = {
  /** The largest upload, as base64, with room for its envelope. */
  api: 60 * MB,
  /** A conversation with the assistant; in the demo much less. */
  chat: 4 * MB,
  demoChat: 256 * 1024,
  /** A file for the assistant. */
  chatFile: 41 * MB,
  /** A voice from a link that asks for a story. */
  recording: 51 * MB,
  /** The doors nobody has signed in at yet: every body is a few fields. */
  signIn: 64 * 1024,
  share: 16 * 1024,
}

/**
 * The refusal to send back, or null. A body of unstated length could be any size: it is refused rather than counted in
 * memory. The header's word is read in any case, as the server reads it.
 */
export function bodyRefusal(h: Headers, max: number, tooLarge = 'request too large') {
  if (h.get('transfer-encoding')?.toLowerCase().includes('chunked')) return Response.json({ error: 'length required' }, { status: 411 })
  if (Number(h.get('content-length') ?? 0) > max) return Response.json({ error: tooLarge }, { status: 413 })
  return null
}
