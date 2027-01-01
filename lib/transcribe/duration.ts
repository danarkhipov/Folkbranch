// How long a recording is, read on the server from the audio itself: the monthly limit for cloud speech must not rest
// on a number the browser sends. Where the sound is made of countable frames (Opus, AAC, MP3) the frames are counted,
// so a changed timestamp does not shorten it; what cannot be read is taken as long as its size could make it.

/** An unread file counts as speech at 16 kbit/s: longer than it likely is, never much shorter. */
const UNREAD_BYTES_PER_SECOND = 2000
/** No compressed recording of speech is denser than 320 kbit/s. */
const MAX_BYTES_PER_SECOND = 40_000

const ascii = (b: Buffer, from: number, to: number) => b.toString('latin1', from, to)

export function audioSeconds(b: Buffer): number {
  const read = (): { seconds: number; raw?: boolean } | null => {
    if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WAVE') return raw(wav(b))
    if (ascii(b, 0, 4) === 'fLaC') return raw(flac(b))
    if (ascii(b, 0, 4) === 'OggS') return { seconds: ogg(b) }
    if (b.length > 4 && b.readUInt32BE(0) === 0x1a45dfa3) return { seconds: webm(b) }
    if (ascii(b, 4, 8) === 'ftyp') return { seconds: mp4(b) }
    return { seconds: mp3(b) }
  }
  const raw = (seconds: number) => ({ seconds, raw: true })
  let found: { seconds: number; raw?: boolean } | null = null
  try { found = read() } catch { /* cut short or not what it says */ }
  if (!found || !(found.seconds > 0) || !Number.isFinite(found.seconds)) return b.length / UNREAD_BYTES_PER_SECOND
  return found.raw ? found.seconds : Math.max(found.seconds, b.length / MAX_BYTES_PER_SECOND)
}

function wav(b: Buffer) {
  let rate = 0, data = 0
  for (let at = 12; at + 8 <= b.length;) {
    const id = ascii(b, at, at + 4), size = b.readUInt32LE(at + 4), body = at + 8
    if (id === 'fmt ') {
      const pcm = [1, 3, 0xfffe].includes(b.readUInt16LE(body))
      rate = pcm ? b.readUInt32LE(body + 4) * b.readUInt16LE(body + 2) * Math.ceil(b.readUInt16LE(body + 14) / 8) : b.readUInt32LE(body + 8)
    }
    // A recorder that was cut off leaves the size unwritten: what is there counts.
    if (id === 'data') data += size && body + size <= b.length ? size : b.length - body
    at = body + size + (size % 2)
    if (!size && id === 'data') break
  }
  return rate ? data / rate : 0
}

function flac(b: Buffer) {
  // STREAMINFO is the first block: 20 bits of rate, then after channels and depth, 36 bits of samples.
  const rate = (b.readUInt32BE(18) >>> 12)
  const samples = (b[21] & 0x0f) * 2 ** 32 + b.readUInt32BE(22)
  return rate ? samples / rate : 0
}

/** The length of one Opus packet, from its first bytes (RFC 6716, section 3.1). */
function opus(packet: Buffer) {
  if (!packet.length) return 0
  const config = packet[0] >> 3, code = packet[0] & 3
  const ms = config < 12 ? [10, 20, 40, 60][config % 4] : config < 16 ? [10, 20][config % 2] : [2.5, 5, 10, 20][config % 4]
  const frames = code === 0 ? 1 : code === 3 ? (packet[1] ?? 0) & 0x3f : 2
  return (ms * frames) / 1000
}

function ogg(b: Buffer) {
  let seconds = 0, rate = 0, granule = 0, codec = ''
  let packet: Buffer[] = []
  const take = () => {
    const p = Buffer.concat(packet)
    packet = []
    if (!codec) {
      codec = ascii(p, 0, 8) === 'OpusHead' ? 'opus' : ascii(p, 1, 7) === 'vorbis' ? 'vorbis' : 'other'
      if (codec === 'vorbis') rate = p.readUInt32LE(12)
      return
    }
    if (codec === 'opus' && ascii(p, 0, 8) !== 'OpusTags') seconds += opus(p)
  }
  for (let at = 0; at + 27 <= b.length && ascii(b, at, at + 4) === 'OggS';) {
    const segments = b[at + 26]
    let body = at + 27 + segments
    const position = b.readBigInt64LE(at + 6)
    if (position > 0n) granule = Number(position)
    for (let i = 0; i < segments; i++) {
      const length = b[at + 27 + i]
      packet.push(b.subarray(body, body + length))
      body += length
      if (length < 255) take()
    }
    at = body
  }
  return codec === 'opus' ? seconds : codec === 'vorbis' && rate ? granule / rate : 0
}

/** An EBML number at `at`: its value and width; `unknown` for a size not written. */
function vint(b: Buffer, at: number, keepMarker = false) {
  const first = b[at]
  const width = Math.clz32(first) - 23
  if (!first || width > 8) throw new Error('not EBML')
  let value = keepMarker ? first : first & (0xff >> width)
  let unknown = value === 0xff >> width
  for (let i = 1; i < width; i++) { value = value * 256 + b[at + i]; unknown &&= b[at + i] === 0xff }
  return { value, width, unknown }
}

// Segment, Cluster, BlockGroup, Tracks and TrackEntry are walked into; a recorder writes the first two without a size.
const INSIDE = new Set([0x18538067, 0x1f43b675, 0xa0, 0x1654ae6b, 0xae])

function webm(b: Buffer) {
  let seconds = 0
  let codec = ''
  for (let at = 0; at < b.length;) {
    const id = vint(b, at, true)
    const size = vint(b, at + id.width)
    const body = at + id.width + size.width
    if (INSIDE.has(id.value)) { at = body; continue }
    if (size.unknown) throw new Error('unknown size')
    if (id.value === 0x86) codec = ascii(b, body, body + size.value)
    if (id.value === 0xa3 || id.value === 0xa1) {
      const track = vint(b, body)
      const flags = b[body + track.width + 2]
      // Several frames laced into one block are not written by recorders: such a file counts by its size.
      if (codec !== 'A_OPUS' || flags & 0x06) throw new Error('not read')
      seconds += opus(b.subarray(body + track.width + 3, body + size.value))
    }
    at = body + size.value
  }
  return seconds
}

const BOXES = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'moof', 'traf', 'mvex'])

function mp4(b: Buffer) {
  let movie = 0, scale = 0, fragments = 0, frames = 0, usual = 0
  const walk = (from: number, to: number) => {
    for (let at = from; at + 8 <= to;) {
      let size = b.readUInt32BE(at), head = 8
      const kind = ascii(b, at + 4, at + 8)
      if (size === 1) { size = Number(b.readBigUInt64BE(at + 8)); head = 16 }
      const end = size ? Math.min(at + size, to) : to
      if (end < at + head) return
      const body = at + head
      if (BOXES.has(kind)) walk(body, end)
      else if (kind === 'mvhd' || kind === 'mdhd') {
        const long = b[body] === 1
        const unit = b.readUInt32BE(body + (long ? 20 : 12))
        const length = long ? Number(b.readBigUInt64BE(body + 24)) : b.readUInt32BE(body + 16)
        if (kind === 'mdhd') scale = unit
        if (unit && length !== 0xffffffff) movie = Math.max(movie, length / unit)
      } else if (kind === 'stsz') frames += b.readUInt32BE(body + 8)
      else if (kind === 'trex') usual = b.readUInt32BE(body + 12)
      else if (kind === 'tfhd') {
        const flags = b.readUInt32BE(body) & 0xffffff
        if (flags & 0x08) usual = b.readUInt32BE(body + 8 + (flags & 0x01 ? 8 : 0) + (flags & 0x02 ? 4 : 0))
      } else if (kind === 'trun') {
        const flags = b.readUInt32BE(body) & 0xffffff
        const count = b.readUInt32BE(body + 4)
        const step = [0x100, 0x200, 0x400, 0x800].filter((f) => flags & f).length * 4
        let row = body + 8 + (flags & 0x01 ? 4 : 0) + (flags & 0x04 ? 4 : 0)
        frames += count
        if (flags & 0x100) for (let i = 0; i < count && row + 4 <= end; i++, row += step) fragments += b.readUInt32BE(row)
        else fragments += count * usual
      }
      at = end
    }
  }
  walk(0, b.length)
  // 20 ms is an Opus frame, and no more than an AAC frame of a phone's recording takes.
  return Math.max(movie, scale ? fragments / scale : 0, (frames * 960) / 48_000)
}

const RATES: Record<number, number[]> = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] }
const KBPS = {
  '3.1': [32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  '2.1': [8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
}

/** MPEG audio, layer III: every frame counted. Zero when most of the file is something else. */
function mp3(b: Buffer) {
  let at = 0, seconds = 0, read = 0
  if (ascii(b, 0, 3) === 'ID3') at = 10 + ((b[6] << 21) | (b[7] << 14) | (b[8] << 7) | b[9])
  const start = at
  while (at + 4 <= b.length) {
    const version = (b[at + 1] >> 3) & 3, layer = (b[at + 1] >> 1) & 3
    const bitrate = (b[at + 2] >> 4) - 1, rate = RATES[version]?.[(b[at + 2] >> 2) & 3]
    if (b[at] !== 0xff || (b[at + 1] & 0xe0) !== 0xe0 || layer !== 1 || !rate || bitrate < 0 || bitrate > 13) { at++; continue }
    const samples = version === 3 ? 1152 : 576
    const length = Math.floor((samples / 8) * KBPS[version === 3 ? '3.1' : '2.1'][bitrate] * 1000 / rate) + ((b[at + 2] >> 1) & 1)
    seconds += samples / rate
    read += length
    at += length
  }
  return read > (b.length - start) * 0.9 ? seconds : 0
}
