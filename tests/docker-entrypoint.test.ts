// The image's entry script says so when nothing is mounted for the data, and starts all the same.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const script = path.resolve(__dirname, '..', 'docker-entrypoint.sh')
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-entry-'))
const run = (mounts: string[], data = '/data') => {
  const file = path.join(work, 'mountinfo')
  fs.writeFileSync(file, mounts.map((m) => `36 35 98:0 / ${m} rw - ext4 /dev/root rw`).join('\n'))
  return spawnSync('sh', [script, 'echo', 'started'], { encoding: 'utf8', env: { ...process.env, FOLKBRANCH_MOUNTINFO: file, DATA_DIR: data, RAILWAY_VOLUME_MOUNT_PATH: '' } })
}

describe.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('the entry script', () => {
  it('warns when the data folder is the container\'s own, and starts', () => {
    const r = run(['/', '/proc'])
    expect([r.status, r.stdout.trim()]).toEqual([0, 'started'])
    expect(r.stderr).toContain('no volume is mounted')
  })

  it.each([['/data', '/data'], ['/mnt/disk', '/mnt/disk/family']])('says nothing with %s mounted', (mount, data) => {
    expect(run(['/', mount], data).stderr).toBe('')
  })
})

describe.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('the ceiling of the heap', () => {
  const heap = (total: number, limit: string, options = '--max-semi-space-size=4') => {
    fs.writeFileSync(path.join(work, 'meminfo'), `MemTotal:       ${total * 1024} kB\n`)
    fs.writeFileSync(path.join(work, 'memory.max'), limit)
    // FOLKBRANCH_CGROUP is a space-separated list. Use a path relative to the fixture directory.
    const r = spawnSync('sh', [script, 'sh', '-c', 'echo $NODE_OPTIONS'], { cwd: work, encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: options, FOLKBRANCH_MEMINFO: path.join(work, 'meminfo'), FOLKBRANCH_CGROUP: 'memory.max', FOLKBRANCH_MOUNTINFO: path.join(work, 'none') } })
    return r.stdout.trim().split('--max-old-space-size=')[1]
  }

  it('follows what the container is given, within bounds', () => {
    expect(heap(16384, 'max')).toBe('2048')
    expect(heap(16384, String(512 * 1048576))).toBe('256')
    expect(heap(16384, String(4096 * 1048576))).toBe('1024')
    expect(heap(1024, 'max')).toBe('256')
    expect(heap(16384, 'max', '--max-old-space-size=300')).toBe('300')
  })
})
