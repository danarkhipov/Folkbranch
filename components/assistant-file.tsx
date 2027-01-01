import { FileText } from 'lucide-react'

/**
 * A file in the conversation. Only the person's own attachment is fetched or opened: a part with any other address (a
 * model can name one, and an old conversation is read back from the browser's storage) is shown by its name alone.
 */
export function FilePart({ url, mediaType, filename }: { url: string; mediaType: string; filename?: string }) {
  const own = url.startsWith('/api/agent/files/')
  if (own && mediaType.startsWith('image/')) return <img loading="lazy" decoding="async" src={url} alt={filename ?? ''} className="h-40 w-auto max-w-full self-start rounded-md object-contain" />
  const inside = <><FileText size={13} /> {filename}</>
  return own ? <a href={url} className="flex items-center gap-1 text-xs underline">{inside}</a> : <span className="flex items-center gap-1 text-xs">{inside}</span>
}
