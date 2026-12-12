import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { guestActor } from '@/lib/api-auth'
import { getAuth, signInMethods } from '@/lib/auth'
import { devLoginOwner } from '@/lib/dev-login'
import { viewerLang } from '@/lib/languages'
import { archiveDateFormat, archiveLang, getSetting, hasUsers, ownCard, personalDateFormat, assistantShownFor } from '@/lib/ops/settings'
import { assistantState } from '@/lib/agent/agent'
import { FamilyApp } from '@/components/family-app'
import type { Me, Role } from '@/lib/types'

export const dynamic = 'force-dynamic'

export default async function Home() {
  if (!hasUsers()) redirect('/setup')
  const h = await headers()
  const archive = archiveLang()
  const lang = viewerLang(h.get('cookie'), h.get('accept-language'), archive)
  const session = await getAuth().api.getSession({ headers: h })
  if (!session) {
    const guest = guestActor(h)
    if (!guest) redirect(devLoginOwner(h) ? '/dev-login' : '/login')
    return <FamilyApp assistant={{ ready: false, reason: 'readers', canFix: false }} me={{ id: guest.userId, name: guest.name, role: 'reader', personId: null, guest: true }} lang={lang} archiveLang={archive} dateFormats={{ archive: archiveDateFormat(), mine: null }} familyName={getSetting('familyName') ?? ''} providers={{ google: false, yandex: false, vk: false, telegram: null, email: false }} />
  }
  const u = session.user as typeof session.user & { role: Role; personId: string | null }
  const me: Me = { id: u.id, name: u.name, role: u.role, personId: ownCard(u.personId) }
  return <FamilyApp assistantShown={assistantShownFor(me.id)} assistant={assistantState({ userId: me.id, name: me.name, role: me.role, personId: me.personId })} me={me} lang={lang} archiveLang={archive} dateFormats={{ archive: archiveDateFormat(), mine: personalDateFormat(me.id) }} familyName={getSetting('familyName') ?? ''} providers={signInMethods()} />
}
