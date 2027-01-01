// What a sign-in service hands over is not left readable in the database, and what was written before stays readable to
// the sign-in library, so nobody is locked out by the change.
import { decryptOAuthToken, setTokenUtil } from 'better-auth/oauth2'
import { expect, it } from 'vitest'
import { getAuth } from '../lib/auth'

it('tokens are sealed when written and old ones are still read', async () => {
  // The library's own context type is narrower than the one this app's plugins make.
  const context = (await getAuth().$context) as unknown as Parameters<typeof setTokenUtil>[1]
  expect(context.options.account?.encryptOAuthTokens).toBe(true)
  const sealed = await setTokenUtil('ya29.open-token', context)
  expect(sealed).not.toContain('open-token')
  expect(await decryptOAuthToken(sealed!, context)).toBe('ya29.open-token')
  expect(await decryptOAuthToken('ya29.written-before', context)).toBe('ya29.written-before')
})
