import { notFound } from 'next/navigation'
import { KitGallery } from '@/components/dev/kit-gallery'

// The kit gallery: every component of components/ui in every variant, size and state, for the UI checks and for the eye.
// It exists in development and when KIT_GALLERY=1 is set (tests/ui/serve.mjs sets it); a real production build answers 404.
export const dynamic = 'force-dynamic'

export default function Page() {
  if (process.env.NODE_ENV === 'production' && process.env.KIT_GALLERY !== '1') notFound()
  return <KitGallery />
}
