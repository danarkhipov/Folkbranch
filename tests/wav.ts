/** Silence of a known length: 8 kHz, one channel, 8 bits, as a WAV file. */
export function wav(seconds: number) {
  const data = Math.round(seconds * 8000)
  const b = Buffer.alloc(44 + data, 0x80)
  b.write('RIFF', 0); b.writeUInt32LE(36 + data, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22)
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(data, 40)
  return b
}
