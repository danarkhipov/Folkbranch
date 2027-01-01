// Hands a file the page made to the browser's download, written once. Browser only.

// Only pass through an unmodified browser-issued blob URL for this origin.
export function localBlobUrl(blob: Blob) {
  const url = URL.createObjectURL(blob)
  const prefix = `blob:${window.location.origin}/`
  const id = url.slice(prefix.length)
  if (url.startsWith(prefix) && /^[a-z0-9_-]+$/i.test(id)) return prefix + encodeURIComponent(id)
  URL.revokeObjectURL(url)
  throw new Error('Invalid local blob URL')
}

/** Saves `data` as `name`. The temporary address is let go after `revokeMs`, long enough for a slow start of the download. */
export function saveBlob(data: Blob | BlobPart, name: string, { type, revokeMs = 30_000 }: { type?: string; revokeMs?: number } = {}) {
  const blob = data instanceof Blob ? data : new Blob([data], type ? { type } : undefined)
  const url = localBlobUrl(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), revokeMs)
}
