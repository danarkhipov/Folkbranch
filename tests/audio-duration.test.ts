// The length of a recording is read from the recording: the monthly limit of cloud speech rests on it.
import { describe, expect, it } from 'vitest'
import { audioSeconds } from '../lib/transcribe/duration'
import { wav } from './wav'

const bytes = (...parts: (Buffer | string | number[])[]) => Buffer.concat(parts.map((p) => Buffer.from(p as never)))
const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b }
/** One 20 ms Opus frame (configuration 31, one frame a packet). */
const OPUS = [0xf8, 1, 2, 3]

const ebml = (id: number[], ...body: Buffer[]) => { const b = Buffer.concat(body); return bytes(id, [0x08, 0, 0, 0, 0].map((v, i) => v + (i ? (b.length / 256 ** (4 - i)) & 0xff : 0)), b) }
/** As a browser's recorder writes it: Segment and Cluster without a size, and every timestamp left at zero. */
const webm = (frames: number) => bytes(
  [0x1a, 0x45, 0xdf, 0xa3, 0x80],
  [0x18, 0x53, 0x80, 0x67, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff],
  ebml([0x16, 0x54, 0xae, 0x6b], ebml([0xae], ebml([0x86], Buffer.from('A_OPUS')))),
  [0x1f, 0x43, 0xb6, 0x75, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff],
  ...Array.from({ length: frames }, () => ebml([0xa3], bytes([0x81, 0, 0, 0x80], OPUS))),
)

const page = (packets: (Buffer | number[])[]) => {
  const head = Buffer.alloc(27)
  head.write('OggS')
  head[26] = packets.length
  return bytes(head, packets.map((p) => p.length), ...packets)
}
const ogg = (frames: number) => bytes(page([Buffer.from('OpusHead' + '\0'.repeat(11))]), page([Buffer.from('OpusTags')]), ...Array.from({ length: frames }, () => page([OPUS])))

const box = (kind: string, ...body: Buffer[]) => { const b = Buffer.concat(body); return bytes(u32(8 + b.length), kind, b) }
const header = (kind: string, scale: number, length: number) => box(kind, u32(0), u32(0), u32(0), u32(scale), u32(length))
const ftyp = box('ftyp', Buffer.from('isom'))
/** A plain file: the header says how long, the table how many frames. */
const m4a = (seconds: number, frames: number) => {
  const table = box('stbl', box('stsz', u32(0), u32(4), u32(frames)))
  const media = box('mdia', header('mdhd', 48000, seconds * 48000), box('minf', table))
  return bytes(ftyp, box('moov', header('mvhd', 1000, seconds * 1000), box('trak', media)))
}
/** A recorder's fragments: the header says nothing, each run lists its samples' lengths. */
const fragmented = (frames: number) => {
  const empty = box('moov', header('mvhd', 1000, 0), box('trak', box('mdia', header('mdhd', 48000, 0))))
  const run = box('trun', u32(0x100), u32(frames), ...Array.from({ length: frames }, () => u32(1024)))
  return bytes(ftyp, empty, box('moof', box('traf', run)))
}

/** MPEG-1 layer III, 128 kbit/s at 44.1 kHz: 417 bytes and 1152 samples a frame. */
const mp3 = (frames: number) => bytes('ID3', [4, 0, 0, 0, 0, 0, 0], ...Array.from({ length: frames }, () => bytes([0xff, 0xfb, 0x90, 0], Buffer.alloc(413))))

const flac = (seconds: number) => {
  const info = Buffer.alloc(34)
  info.writeUInt32BE(((48000 << 12) | (1 << 9) | (15 << 4)) >>> 0, 10)
  info.writeUInt32BE(seconds * 48000, 14)
  return bytes('fLaC', [0x80, 0, 0, 34], info)
}

describe('how long a recording is', () => {
  it.each([
    ['WAV', wav(12), 12],
    ['WebM from a browser', webm(500), 10],
    ['Ogg Opus', ogg(500), 10],
    ['MP4', m4a(30, 1500), 30],
    ['MP4 in fragments', fragmented(469), 10.005],
    ['MP3', mp3(383), 10.005],
    ['FLAC', flac(42), 42],
  ])('%s', (_kind, file, seconds) => {
    expect(audioSeconds(file)).toBeCloseTo(seconds, 1)
  })

  it('counts the frames there are when the header says less', () => {
    expect(audioSeconds(m4a(1, 3000))).toBeCloseTo(60, 1)
  })

  it('takes what it cannot read as long as its size could make it, and never a big file as a moment', () => {
    expect(audioSeconds(Buffer.alloc(20_000, 7))).toBeCloseTo(10)
    expect(audioSeconds(webm(500).subarray(0, 40))).toBeCloseTo(0.02)
    expect(audioSeconds(bytes(webm(1), ebml([0xec], Buffer.alloc(400_000))))).toBeGreaterThan(9)
  })
})
