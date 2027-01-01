import * as look from '../../ops/chart-look'
import { route } from '../route-primitives'

/** The chart's look, the same in HTTP and in the browser demo's worker. */
export const lookRoutes = [
  route('GET', 'chart-look', 'chart.look', 'How the family chart looks: lines, portraits and paper', () => look.getChartLook()),
  route('PUT', 'chart-look', 'settings.edit', 'Choose how the family chart looks for everyone (owner)', async ({ actor, body }) => look.setChartLook(actor, await body())),
]
