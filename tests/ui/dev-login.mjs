// Developer sign-in in a browser. With FOLKBRANCH_DEV_LOGIN (and the archive marked), opening `/` with no account goes straight
// into the app as the owner. Without the variable, `/` shows the invitation-only screen and /dev-login is a plain 404,
// whatever headers are sent. Run through scripts/ui-check.mjs: FG_URL is the copy that has developer sign-in on.
import http from 'node:http'
import { browser, finish, ok, O, shot, sleep } from './lib.mjs'
import { startApp } from './serve.mjs'

const br = await browser()
const visitor = async () => {
  const ctx = await br.newContext({ viewport: { width: 1280, height: 800 }, locale: 'en-GB' })
  await ctx.addInitScript(() => { try { localStorage.setItem('folkbranch-tour', '1') } catch {} })
  return { ctx, page: await ctx.newPage() }
}

// On: no cookie, no link.
{
  const { ctx, page } = await visitor()
  const first = await page.goto(O + '/')
  await page.locator('.pcard').first().waitFor({ timeout: 60000 })
  await sleep(500)
  const url = new URL(page.url())
  ok('on: opening / goes straight into the app', url.pathname === '/' && (await page.locator('.pcard').count()) > 0, page.url())
  ok('on: the sign-in screen was never shown', !(await page.getByText('Sign-in by invitation only').count()))
  const me = await page.evaluate(async () => (await fetch('/api/v1/me')).json())
  ok('on: the session is the owner\'s', me.role === 'owner', JSON.stringify(me).slice(0, 80))
  ok('on: the cookie is HttpOnly and not Secure (plain http)', (await ctx.cookies()).some((c) => /session_token/.test(c.name) && c.httpOnly && !c.secure))
  await shot(page, 'dev-login-on')
  // Signing out leaves the sign-in screen no more than a moment: the next visit is signed in again.
  const again = await page.goto(O + '/login')
  await page.locator('.pcard').first().waitFor({ timeout: 60000 })
  ok('on: /login sends a visitor on to the app too', new URL(page.url()).pathname === '/')
  ok('on: ?next= is followed on this site only', await (async () => {
    const c2 = await br.newContext(); const p2 = await c2.newPage()
    await p2.goto(O + '/dev-login?next=' + encodeURIComponent('//evil.test/x'))
    await p2.locator('.pcard').first().waitFor({ timeout: 60000 })
    const here = new URL(p2.url()).origin === O
    await c2.close(); return here
  })())
  void first; void again
  await ctx.close()
}

// Off: a copy started without the variable (and with an unmarked archive).
const off = await startApp({ port: 3709 })
try {
  const B = off.B
  const { ctx, page } = await visitor()
  await page.goto(B + '/')
  await page.getByText('Sign-in by invitation only').waitFor({ timeout: 60000 })
  ok('off: / shows the invitation-only screen', new URL(page.url()).pathname === '/login' && (await page.locator('.pcard').count()) === 0, page.url())
  const dev = await page.goto(B + '/dev-login')
  ok('off: /dev-login is a plain 404', dev.status() === 404)
  ok('off: and set no cookie', !(await ctx.cookies()).some((c) => /session_token/.test(c.name)))
  await shot(page, 'dev-login-off')
  await ctx.close()
  for (const headers of [{}, { 'x-forwarded-for': '203.0.113.9' }, { 'x-real-ip': '127.0.0.1' }, { forwarded: 'for=127.0.0.1' }]) {
    const r = await fetch(B + '/dev-login', { redirect: 'manual', headers })
    ok(`off: /dev-login answers 404 ${Object.keys(headers).join(',') || 'with no extra headers'}`, r.status === 404 && !r.headers.getSetCookie().length)
  }
  const door = await fetch(B + '/api/auth/family/dev-session', { redirect: 'manual' })
  ok('off: the door behind it is a 404 too', door.status === 404)
  // The refusal is the app's own 404: the same status, type and caching as a page that is not there, and as an unknown auth path.
  const same = async (a, b, what) => {
    const [x, y] = await Promise.all([fetch(B + a, { redirect: 'manual' }), fetch(B + b, { redirect: 'manual' })])
    const sig = (r) => [r.status, r.headers.get('content-type'), r.headers.get('cache-control')].join(' | ')
    ok(`off: ${what} looks the same as an unknown one`, sig(x) === sig(y), `${sig(x)}  vs  ${sig(y)}`)
  }
  await same('/dev-login', '/no-such-page-here', '/dev-login')
  await same('/api/auth/family/dev-session', '/api/auth/family/no-such-door', 'the door behind it')
} finally { off.stop() }

// On, but sent through a proxy header: still a 404, with the real server (not a unit test).
for (const headers of [{ 'x-forwarded-for': '203.0.113.9' }, { 'x-real-ip': '127.0.0.1' }, { forwarded: 'for=127.0.0.1' }, { 'cf-connecting-ip': '203.0.113.9' }]) {
  const r = await fetch(O + '/dev-login', { redirect: 'manual', headers })
  ok(`on, but ${Object.keys(headers)[0]} given: 404 and no cookie`, r.status === 404 && !r.headers.getSetCookie().length)
}
// On, but a page on another site sent the visitor: the browser says so, and it is a 404.
{
  const r = await fetch(O + '/dev-login', { redirect: 'manual', headers: { 'sec-fetch-site': 'cross-site' } })
  ok('on, but Sec-Fetch-Site: cross-site: 404 and no cookie', r.status === 404 && !r.headers.getSetCookie().length)
  const okRes = await fetch(O + '/dev-login', { redirect: 'manual', headers: { 'sec-fetch-site': 'none' } })
  ok('on, and Sec-Fetch-Site: none (a typed address): signs in', okRes.status === 302 && okRes.headers.getSetCookie().length > 0)
  const again = await fetch(O + '/dev-login', { redirect: 'manual', headers: { 'sec-fetch-site': 'none', cookie: okRes.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ') } })
  ok('on, already signed in: goes on and sets no second cookie', again.status === 302 && !again.headers.getSetCookie().length)
}
// A Host that is not loopback needs a raw request: fetch will not send one.
const withHost = (host) => new Promise((resolve, reject) => {
  const u = new URL(O)
  http.get({ host: u.hostname, port: u.port, path: '/dev-login', headers: { host } }, (res) => { res.resume(); resolve({ status: res.statusCode, cookies: res.headers['set-cookie'] ?? [] }) }).on('error', reject)
})
for (const host of ['family.example.org', '192.168.1.5:3708', 'localhost.evil.test']) {
  const r = await withHost(host)
  ok(`on, but Host ${host}: 404 and no cookie`, r.status === 404 && !r.cookies.length, String(r.status))
}
await br.close()
finish()
