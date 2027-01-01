// Where the server may call by itself: one judgement of an address, whoever typed it and whatever is sent there. No real
// service is called: the servers here run on this computer.
import http from 'node:http'
import net, { type AddressInfo } from 'node:net'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Actor } from '../lib/ops/core'
import { fetchRemote, isPrivateAddress } from '../lib/ops/media'
import { callOut, ownService, placeOf } from '../lib/outbound'
import { saveFaces } from '../lib/faces/service'
import { saveMethod } from '../lib/sign-in-methods'
import { saveTranscription, transcribe } from '../lib/transcribe/service'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const open: { close: () => unknown }[] = []
afterEach(() => { for (const s of open.splice(0)) s.close() })
async function listening<T extends net.Server>(server: T) {
  open.push(server)
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  return (server.address() as AddressInfo).port
}
const METADATA = ['169.254.169.254', '::ffff:169.254.169.254', '::ffff:a9fe:a9fe', '::ffff:0:a9fe:a9fe', '::a9fe:a9fe', '64:ff9b::a9fe:a9fe', '2002:a9fe:a9fe::1', 'fd00:ec2::254']

describe('what kind of place an address is', () => {
  it.each(METADATA)('%s is never called, however the IPv4 address is wrapped', (ip) => {
    expect(placeOf(ip)).toBe('blocked')
    expect(isPrivateAddress(ip)).toBe(true)
  })
  it.each([['::7f00:1', 'loopback'], ['::ffff:0:7f00:1', 'loopback'], ['64:ff9b::7f00:1', 'loopback'], ['2002:7f00:1::1', 'loopback'], ['64:ff9b::c0a8:1', 'private'], ['fec0::1', 'private'], ['192.168.1.5', 'private'], ['100.64.0.9', 'private'],
    ['224.0.0.1', 'blocked'], ['255.255.255.255', 'blocked'], ['240.0.0.1', 'blocked'], ['ff02::1', 'blocked'], ['::', 'blocked'],
    ['64:ff9b::808:808', 'public'], ['2002:808:808::1', 'public'], ['2606:4700::1111', 'public'], ['8.8.8.8', 'public']] as const)('%s is %s', (ip, place) => {
    expect(placeOf(ip)).toBe(place)
  })
})

describe('services of the owner\'s own', () => {
  it('speech at home works: a form with the recording reaches it whole', async () => {
    let heard = ''
    const port = await listening(http.createServer((req, res) => {
      const parts: Buffer[] = []
      req.on('data', (c: Buffer) => parts.push(c)).on('end', () => {
        if (req.url!.endsWith('/audio/transcriptions')) heard = `${req.headers['content-type']} ${Buffer.concat(parts)}`
        res.setHeader('content-type', 'application/json')
        res.end(req.url!.endsWith('/models') ? '{"data":[]}' : '{"text":"у реки"}')
      })
    }))
    await saveTranscription(owner, { provider: 'custom', key: 'home', baseUrl: `http://localhost:${port}/v1` })
    expect((await transcribe(owner, { bytes: Buffer.from('voice-bytes'), name: 'a.webm', mime: 'audio/webm' })).text).toBe('у реки')
    expect(heard).toMatch(/^multipart\/form-data; boundary=/)
    expect(heard).toContain('voice-bytes')
  })
  it('speech, faces and mail refuse a cloud\'s metadata address, in any of its forms', async () => {
    for (const ip of METADATA) {
      const host = ip.includes(':') ? `[${ip}]` : ip
      await expect(saveTranscription(owner, { provider: 'custom', key: 'k', baseUrl: `http://${host}/v1` })).rejects.toMatchObject({ status: 502 })
      await expect(saveFaces(owner, { provider: 'compreface', key: 'k', baseUrl: `http://${host}` })).rejects.toMatchObject({ status: 502 })
      await expect(saveMethod(owner, 'email', { host: ip, port: '25', user: 'u', password: 'p' })).rejects.toMatchObject({ status: 400 })
      await expect(fetchRemote(`http://${host}/x.jpg`)).rejects.toMatchObject({ message: 'address not allowed' })
    }
    await expect(saveTranscription(owner, { provider: 'custom', key: 'k', baseUrl: 'http://metadata.google.internal/v1' })).rejects.toMatchObject({ status: 502 })
  }, 20_000)
  it('an address the owner typed goes through the guard, never through a plain fetch', async () => {
    // Without the guard these fail as well, only later and for want of an answer: what matters is that nothing was called.
    const plain = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ data: [] }))
    try {
      for (const host of ['169.254.169.254', 'metadata.google.internal']) {
        await expect(saveTranscription(owner, { provider: 'custom', key: 'k', baseUrl: `http://${host}/v1` })).rejects.toMatchObject({ status: 502 })
        await expect(saveFaces(owner, { provider: 'compreface', key: 'k', baseUrl: `http://${host}` })).rejects.toMatchObject({ status: 502 })
      }
      expect(plain).not.toHaveBeenCalled()
    } finally { plain.mockRestore() }
  })
  it('speech and faces follow no redirect: the second address never hears of the key', async () => {
    const heard: string[] = []
    const other = await listening(http.createServer((q, r) => { heard.push(q.url!); r.setHeader('content-type', 'application/json'); r.end('{"data":[],"faces":[]}') }))
    const port = await listening(http.createServer((q, r) => { r.writeHead(302, { location: `http://127.0.0.1:${other}${q.url}` }); r.end() }))
    await expect(saveTranscription(owner, { provider: 'custom', key: 'k', baseUrl: `http://127.0.0.1:${port}/v1` })).rejects.toMatchObject({ status: expect.any(Number) })
    await expect(saveFaces(owner, { provider: 'compreface', key: 'k', baseUrl: `http://127.0.0.1:${port}` })).rejects.toMatchObject({ status: expect.any(Number) })
    expect(heard).toEqual([])
  })
  it('no redirect is followed, so the key stays with the address it was typed for', async () => {
    let second = 0
    const other = await listening(http.createServer((_q, r) => { second++; r.end('{}') }))
    const port = await listening(http.createServer((_q, r) => { r.writeHead(302, { location: `http://127.0.0.1:${other}/` }); r.end() }))
    const url = new URL(`http://127.0.0.1:${port}/v1/models`)
    expect((await callOut(url, {}, ownService(url))).status).toBe(302)
    expect(second).toBe(0)
  })
  it('a mail server at home is reached and checked', async () => {
    const said: string[] = []
    const port = await listening(net.createServer((s) => {
      s.write('220 home ESMTP\r\n')
      s.on('error', () => {})
      s.on('data', (d) => {
        const line = String(d).trim()
        said.push(line.split(' ')[0])
        s.write(/^EHLO/i.test(line) ? '250-home\r\n250 AUTH PLAIN\r\n' : /^AUTH/i.test(line) ? '235 ok\r\n' : /^QUIT/i.test(line) ? '221 bye\r\n' : '250 ok\r\n')
      })
    }))
    const status = await saveMethod(owner, 'email', { host: 'localhost', port: String(port), user: 'archive', password: 'secret' })
    expect(status.methods.find((x) => x.id === 'email')).toMatchObject({ on: true, source: 'app' })
    expect(said).toContain('AUTH')
  })
})
