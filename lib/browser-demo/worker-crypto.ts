// Browser equivalent of the synchronous SHA-1 used only for stable fact IDs.
// SHA-1 here is a compact deterministic label, not a security primitive.
import { sha1 } from '@noble/hashes/legacy.js'

export function createHash(algorithm: string) {
  if (algorithm !== 'sha1') throw new Error('Unsupported browser hash')
  const state = sha1.create()
  return {
    update(text: string) { state.update(new TextEncoder().encode(text)); return this },
    digest(encoding: string) {
      if (encoding !== 'base64url') throw new Error('Unsupported browser hash encoding')
      return btoa(String.fromCharCode(...state.digest())).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    },
  }
}
