// How a key for a program is given and taken away, in one place for the settings screen, REST (lib/ops/tokens.ts) and the
// server's command line (scripts/folkbranch.mjs). Plain JavaScript that needs nothing but Node: it is copied beside the
// command into the Docker image and the bundle, where there is no build and no TypeScript.
import { createHash, randomBytes } from 'node:crypto'

const DAY = 86_400_000
/** How long a key works when nobody said: a forgotten one ends by itself. */
export const DEFAULT_TOKEN_DAYS = 90
const MAX_DAYS = 3650
const MAX_NAME = 200

export const tokenHash = (token) => createHash('sha256').update(token).digest('hex')

/**
 * Writes a new key and returns it, the only time it is seen. `expiresInDays`: a number of days, `null` for a key with no end
 * (only when that was asked for), and left out for DEFAULT_TOKEN_DAYS.
 */
export function grantToken(db, { name, role, review = true, expiresInDays = DEFAULT_TOKEN_DAYS, createdBy }, now = Date.now()) {
  const title = String(name ?? '').trim()
  if (!title || title.length > MAX_NAME) throw new Error(`a token needs a name of up to ${MAX_NAME} characters`)
  if (role !== 'reader' && role !== 'editor') throw new Error('a token is a reader or an editor')
  if (expiresInDays !== null && !(Number.isInteger(expiresInDays) && expiresInDays >= 1 && expiresInDays <= MAX_DAYS)) throw new Error(`a token lasts from 1 to ${MAX_DAYS} whole days`)
  const token = `fb_${randomBytes(32).toString('base64url')}`
  const id = randomBytes(9).toString('base64url')
  const expiresAt = expiresInDays === null ? null : now + expiresInDays * DAY
  db.prepare('insert into api_tokens (id, name, token_hash, role, review, created_by, created_at, expires_at) values (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, title, tokenHash(token), role, review ? 1 : 0, createdBy, now, expiresAt)
  return { id, token, expiresAt }
}

/**
 * Ends keys at once, with what they left waiting for review: a key is taken away because it is no longer trusted, and its draft
 * could still be accepted by someone who does not know that. Returns the ids of files uploaded for those drafts, which nothing
 * needs any more, and how many of the keys were still in use.
 */
export function endTokens(db, ids, by, now = Date.now()) {
  const files = []
  let ended = 0
  for (const id of ids) {
    ended += db.prepare('update api_tokens set revoked_at = ? where id = ? and revoked_at is null').run(now, id).changes
    for (const draft of db.prepare("select id, ops from proposals where author_id = ? and author_kind = 'token' and status = 'pending'").all(id)) {
      files.push(...waitingFiles(draft.ops))
      db.prepare("update proposals set status = 'rejected', resolved_at = ?, resolved_by = ? where id = ?").run(now, by, draft.id)
    }
  }
  return { ended, files }
}

/** The uploads a draft holds: a photo or a voice recording is stored before anyone accepts it. */
function waitingFiles(ops) {
  try {
    return JSON.parse(ops).flatMap((o) => (o.op === 'upload_photo' ? [o.args?.row?.id] : o.op === 'create_story' ? [o.args?.audio?.id] : [])).filter((id) => typeof id === 'string' && /^[\w-]+$/.test(id))
  } catch {
    return []
  }
}
