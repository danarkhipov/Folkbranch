import { CHART_LOOK, STATS_CONSENT } from '@/lib/release-flags'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { guestActor } from '@/lib/api-auth'
import { getAuth, signInMethods } from '@/lib/auth'
import { devLoginOwner } from '@/lib/dev-login'
import { viewerLang } from '@/lib/languages'
import { archiveDateFormat, archiveLang, getSetting, hasUsers, ownCard, personalDateFormat, assistantShownFor } from '@/lib/ops/settings'
import { getChartLook } from '@/lib/ops/chart-look'
import { assistantState } from '@/lib/agent/agent'
import { FamilyApp } from '@/components/family-app'
import { StatsConsent } from '@/components/stats-consent'
import { statsAsk } from '@/lib/stats'
import { markActive } from '@/lib/stats-marks'
import { withViewerLang } from '@/lib/ops/app-config'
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
    return <FamilyApp assistant={{ ready: false, reason: 'readers', canFix: false }} me={{ id: guest.userId, name: guest.name, role: 'reader', personId: null, guest: true }} lang={lang} archiveLang={archive} dateFormats={{ archive: archiveDateFormat(), mine: null }} familyName={getSetting('familyName') ?? ''} chartLook={CHART_LOOK ? getChartLook() : undefined} providers={{ google: false, yandex: false, vk: false, telegram: null, email: false }} />
  }
  const u = session.user as typeof session.user & { role: Role; personId: string | null }
  const me: Me = { id: u.id, name: u.name, role: u.role, personId: ownCard(u.personId) }
  markActive()
  // The one question about the daily summary comes before the app itself: the last step of setting up, or once on the next visit.
  const ask = STATS_CONSENT && withViewerLang(lang, () => statsAsk(me))
  if (ask) return <StatsConsent lang={lang} ask={ask} />
  return <FamilyApp assistantShown={assistantShownFor(me.id)} assistant={assistantState({ userId: me.id, name: me.name, role: me.role, personId: me.personId })} me={me} lang={lang} archiveLang={archive} dateFormats={{ archive: archiveDateFormat(), mine: personalDateFormat(me.id) }} familyName={getSetting('familyName') ?? ''} chartLook={CHART_LOOK ? getChartLook() : undefined} providers={signInMethods()} />
}
