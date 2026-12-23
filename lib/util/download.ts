// Hands a file the page made to the browser's download, written once. Browser only.

/** Saves `data` as `name`. The temporary address is let go after `revokeMs`, long enough for a slow start of the download. */
export function saveBlob(data: Blob | BlobPart, name: string, { type, revokeMs = 30_000 }: { type?: string; revokeMs?: number } = {}) {
  const blob = data instanceof Blob ? data : new Blob([data], type ? { type } : undefined)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), revokeMs)
}
