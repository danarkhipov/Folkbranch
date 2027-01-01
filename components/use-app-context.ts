'use client'
// The app's context (lib/client.tsx), built from what the shell holds. Rebuilt when the family or a setting changes, not on
// each click: what the chart shows now is in here, who is selected is not. Split from family-app.tsx.
import { useMemo } from 'react'
import type { AppCtx } from '@/lib/client'
import { Family } from '@/lib/kinship'
import { personName, type Graph, type Person } from '@/lib/types'
import type { ChartScope } from './chart-scope'
import type { Panels } from './use-panels'

export interface Lookups { byId: Map<string, Person>; family: Family }
export const lookupsOf = (graph: Graph): Lookups => ({ byId: new Map(graph.persons.map((p) => [p.id, p])), family: new Family(graph) })

/** What the lists read from, and what the bar says about it: the part of the family the chart is showing. */
export function useViewOfFamily({ graph, lookups, scope, t }: { graph: Graph | undefined; lookups: Lookups | null; scope: ChartScope; t: (key: string) => string }) {
  // So a relative of one side is not buried in the other's.
  const view = scope.shown ?? graph
  const inView = useMemo(() => (graph && view && view !== graph ? new Set(view.persons.map((p) => p.id)) : null), [graph, view])
  const root = scope.rootId ? lookups?.byId.get(scope.rootId) : undefined
  const names = { all: t('Some branches are collapsed'), ancestors: t('Ancestors'), descendants: t('Descendants'), near: t('Closest family'), hourglass: t('Hourglass') }
  const label = `${names[scope.scope]}${scope.scope !== 'all' && root ? `: ${personName(root) || t('Untitled')}` : ''}`
  return { view, inView, label }
}

type Fixed = Pick<AppCtx, 'me' | 'lang' | 'archiveLang' | 'dates' | 'dateFormats' | 'familyName' | 'assistantShown' | 'setAssistantShown' | 't' | 'canEdit' | 'rootsBelow' | 'focus' | 'notify' | 'undoEntry' | 'undoStep'>

export function useAppContext({ fixed, graph, lookups, view, panels, flip, deletes, showAll }: {
  fixed: Fixed; graph: Graph | undefined; lookups: Lookups | null; view: ReturnType<typeof useViewOfFamily>; panels: Panels; flip: () => void
  deletes: { deletePerson: (id: string) => void; clearAll: () => void }; showAll: () => void
}) {
  const { setPhoto, setQuick, confirm, openImport, openSearch, openSettings } = panels
  return useMemo<AppCtx | null>(() => {
    if (!graph || !lookups) return null
    return {
      ...fixed,
      graph,
      ...lookups,
      openPhoto: (id, list) => setPhoto({ id, list }),
      confirm,
      quickAdd: (type, to, otherParent) => setQuick({ type, to, otherParent }),
      view: view.view!,
      inView: view.inView,
      viewInfo: view.inView ? { label: view.label, reset: showAll } : null,
      commands: {
        addPerson: (at) => setQuick({ type: null, to: null, at }),
        importFile: () => openImport(),
        search: openSearch,
        // Turning over is rebuilt with the direction, which is among what rebuilds this.
        flip,
        ...deletes,
        settings: openSettings,
      },
    }
  }, [graph, lookups, fixed.me, fixed.lang, fixed.archiveLang, fixed.dates, fixed.dateFormats, fixed.familyName, fixed.assistantShown, fixed.setAssistantShown, fixed.focus, fixed.rootsBelow, view.view, view.inView, view.label, showAll]) // eslint-disable-line react-hooks/exhaustive-deps
}
