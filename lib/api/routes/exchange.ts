import { describeApp, GUIDE_TOPICS } from '@/lib/ops/guide'
import { gapsRoute } from './shared-discovery'
import * as gedcom from '@/lib/ops/gedcom'
import { caseFiles, previewCase } from '@/lib/ops/kinship-case'
import * as people from '@/lib/ops/people'
import { dispatch } from '@/lib/ops/proposals'
import { OPS } from '@/lib/ops/registry'
import * as settings from '@/lib/ops/settings'
import { parseFamilyText, planFamilyText, serializeFamilyText } from '@/lib/textformat'
import { type Route, op, route } from '../router'

export const exchangeRoutes: Route[] = [
  route('GET', 'guide', 'archive.survey', 'How to use this app, one topic at a time (?topic=overview|people|sources|media|pages|genogram|map|charts|history|privacy|import|operations|limits): documentation only, no archive data', ({ query }) => describeApp(GUIDE_TOPICS.find((t) => t === query.get('topic')) ?? 'overview')),
  gapsRoute,
  route('GET', 'history', 'history.read', 'Recent changes', ({ actor, query }) => settings.listHistory(actor, Math.min(Number(query.get('limit')) || 100, 500), undefined, Number(query.get('offset')))),
  route('GET', 'persons/:id/history', 'history.read', 'What was changed about one person, by whom and when', ({ actor, params, query }) => settings.listHistory(actor, 100, params.id, Number(query.get('offset')))),
  op('POST', 'history/:id/undo', 'undo', ({ params }) => ({ historyId: params.id })),
  op('POST', 'history/:id/rollback', 'rollback_to', ({ params }) => ({ historyId: params.id })),
  op('POST', 'history/:id/undo-person', 'undo_person', ({ params }, body) => ({ historyId: params.id, personId: body?.personId })),

  route('GET', 'text/export', 'archive.survey', 'The graph in the text format', ({ actor }) => new Response(serializeFamilyText(people.getGraph(actor), settings.getSetting('familyName') ?? ''), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })),
  route('POST', 'text/preview', 'archive.survey', 'What a text import would do, changing nothing', async ({ actor, body }) => {
    const b = OPS.import_text.input.parse(await body()) as { text: string; resolutions?: Record<string, string> }
    const { ops, ...plan } = planFamilyText(parseFamilyText(b.text), people.getGraph(actor), b.resolutions)
    return { ...plan, operations: ops.length }
  }),
  op('POST', 'text/import', 'import_text'),

  route('POST', 'case/preview', 'tree.import', 'Count what a kinship research case holds', async ({ actor, req }) => previewCase(actor, caseFiles.parse(await req.json()))),
  op('POST', 'case/import', 'import_kinship_case'),

  route('POST', 'gedcom/preview', 'tree.import', 'Count what a GEDCOM file holds', async ({ actor, req, query }) => gedcom.previewGedcom(actor, gedcom.uploadedTree(await req.arrayBuffer(), query.get('encoding')))),
  { method: 'POST', path: 'gedcom/import', summary: OPS.import_gedcom.description, op: 'import_gedcom', access: OPS.import_gedcom.access, handler: async ({ actor, req, query }) => dispatch(actor, 'import_gedcom', { text: gedcom.uploadedTree(await req.arrayBuffer(), query.get('encoding'), true), mode: query.get('mode') ?? 'add' }) },
  route('GET', 'gedcom/export', 'archive.survey', 'The graph as GEDCOM; living=hide hides the living; version=7.0 or 5.5.1 selects the format', ({ actor, query }) => {
    const version = query.get('version') === '7.0' ? '7.0' : '5.5.1'
    const body = gedcom.exportGedcom(actor, query.get('living') === 'hide', version, query.get('health') === 'include')
    return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': `attachment; filename="family-${version}.ged"`, 'X-Export-Size': String(Buffer.byteLength(body)) } })
  }),
]
