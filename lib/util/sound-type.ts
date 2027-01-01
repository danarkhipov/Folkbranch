/** What a sound file says it is, from its first bytes: a browser's recording, a phone's, or an old tape turned into a file. */
export function soundType(b: Uint8Array): { mime: string; ext: string } | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to))
  if (b.length < 12) return null
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return { mime: 'audio/webm', ext: '.webm' }
  if (ascii(0, 4) === 'OggS') return { mime: 'audio/ogg', ext: '.ogg' }
  if (ascii(4, 8) === 'ftyp') return { mime: 'audio/mp4', ext: '.m4a' }
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WAVE') return { mime: 'audio/wav', ext: '.wav' }
  if (ascii(0, 4) === 'fLaC') return { mime: 'audio/flac', ext: '.flac' }
  if (ascii(0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return { mime: 'audio/mpeg', ext: '.mp3' }
  return null
}

// Ignore the file name and the browser's MIME hint when making a navigable blob URL.
export async function audioPreview(source: Blob) {
  const type = soundType(new Uint8Array(await source.slice(0, 12).arrayBuffer()))
  return type && { blob: source.slice(0, source.size, type.mime), name: 'voice' + type.ext }
}
