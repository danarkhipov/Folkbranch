type Manifest = { version: 1; database: string; media: string }

/** Verify both immutable seed files before writing either to local storage. */
export async function verifySeed(manifest: unknown, database: ArrayBuffer, media: ArrayBuffer) {
  if (!manifest || typeof manifest !== 'object') throw new Error('Invalid demo seed manifest')
  const data = manifest as Partial<Manifest>
  if (data.version !== 1 || typeof data.database !== 'string' || typeof data.media !== 'string' || !/^[a-f0-9]{64}$/.test(data.database) || !/^[a-f0-9]{64}$/.test(data.media)) throw new Error('Invalid demo seed manifest')
  const digest = async (bytes: ArrayBuffer) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  const [databaseHash, mediaHash] = await Promise.all([digest(database), digest(media)])
  if (databaseHash !== data.database || mediaHash !== data.media) throw new Error('Demo files are from different versions; please retry')
}
