import fs from 'node:fs'
import path from 'node:path'

// Only hand a complete input to mapshaper/unzip, even when two builds share a cache.
export async function mapSource(url: string, file: string) {
  const atlas = /^https:\/\/raw\.githubusercontent\.com\/nvkelso\/natural-earth-vector\/v5\.1\.2\/geojson\/(ne_50m_[a-z0-9_]+\.geojson)$/
  const places = /^https:\/\/download\.geonames\.org\/export\/dump\/((?:cities500|alternateNamesV2|alternatenames\/[A-Z]{2})\.zip|(?:admin1CodesASCII|countryInfo)\.txt)$/
  const input = atlas.exec(url) ?? places.exec(url)
  if (!input || input[1].replace('/', '_') !== path.basename(file)) throw new Error('Unexpected map input')
  const cached = fs.lstatSync(file, { throwIfNoEntry: false })
  if (cached && !cached.isFile()) throw new Error('Expected a regular map input')
  if (cached?.size) return file
  const res = await fetch(url, { redirect: 'error' })
  if (!res.ok) throw new Error(`${path.basename(file)}: ${res.status}`)
  const bytes = Buffer.from(await res.arrayBuffer())
  if (file.endsWith('.geojson')) {
    const data = JSON.parse(bytes.toString('utf8'))
    if (data?.type !== 'FeatureCollection' || !Array.isArray(data.features)) throw new Error('Expected GeoJSON')
  } else if (file.endsWith('.zip')) {
    if (bytes.length < 22 || bytes.readUInt32LE() !== 0x04034b50) throw new Error('Expected a ZIP file')
  } else if (!bytes.includes(9) || bytes.includes(0)) throw new Error('Expected tab-separated text')
  const dir = fs.mkdtempSync(path.join(path.dirname(file), '.download-'))
  try {
    const tmp = path.join(dir, 'input')
    fs.writeFileSync(tmp, bytes, { flag: 'wx' })
    fs.renameSync(tmp, file)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
  return file
}
