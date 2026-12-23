import { CHART_LOOK } from '@/lib/release-flags'
import * as look from '../../ops/chart-look'
import { human, open } from '../route-primitives'

/** The chart's look, the same in HTTP and in the browser demo's worker. */
export const lookRoutes = !CHART_LOOK ? [] : [
  // For screens only, a viewer's by link too: how the chart looks is nothing an agent works with.
  { ...open('chart-look', 'How the family chart looks: lines, portraits and paper', () => look.getChartLook()), human: true },
  human('PUT', 'chart-look', 'Choose how the family chart looks for everyone (owner)', async ({ actor, body }) => look.setChartLook(actor, await body())),
]
