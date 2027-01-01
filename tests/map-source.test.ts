import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'
import { mapSource } from '../scripts/map-source'

const url = 'https://maps.example/input'
afterEach(() => { vi.unstubAllGlobals() })

test('only complete map downloads become cache entries, then the cache works offline', async ({ onTestFinished }) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'map-source-'))
  onTestFinished(() => fs.rmSync(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'places.txt')
  const get = vi.fn().mockResolvedValueOnce(new Response('<html>unavailable</html>')).mockResolvedValueOnce(new Response('1\tTown\n'))
  vi.stubGlobal('fetch', get)
  await expect(mapSource(url, file)).rejects.toThrow('tab-separated')
  expect(fs.readdirSync(dir)).toEqual([])
  await mapSource(url, file)
  expect(fs.readFileSync(file, 'utf8')).toBe('1\tTown\n')
  expect(await mapSource(url, file)).toBe(file)
  expect(get).toHaveBeenCalledTimes(2)
  expect(get).toHaveBeenCalledWith(url, { redirect: 'error' })
})
