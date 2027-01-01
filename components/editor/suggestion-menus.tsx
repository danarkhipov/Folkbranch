'use client'
// "#" for tags and "@" for people and pages.
import { useState } from 'react'
import { filterSuggestionItems } from '@blocknote/core/extensions'
import { SuggestionMenuController, type FloatingUIOptions } from '@blocknote/react'
import { findByName } from '@/lib/name-match'
import { matchPages } from '@/lib/page-mentions'
import { personName, shownTags, type Graph, type PageMeta, type Person } from '@/lib/types'
import { MentionMenu, MentionMore, MentionQuery, type MentionItem } from '../mention-menu'
import type { schema } from './schema'

export interface MenusInput {
  editor: typeof schema.BlockNoteEditor
  graph: Graph
  people: Person[]
  pages: PageMeta[]
  pageId: string
  floatingUIOptions: FloatingUIOptions | undefined
  addTag: (name: string) => void
  putPageLink: (pageId: string) => void
  t: (phrase: string) => string
}

export function SuggestionMenus({ editor, graph, people, pages, pageId, floatingUIOptions: menuPlace, addTag, putPageLink, t }: MenusInput) {
  const [mentionQuery, setMentionQuery] = useState('')
  const [mentionMore, setMentionMore] = useState(0)
  return (
    <>
            <SuggestionMenuController
              triggerCharacter="#"
              floatingUIOptions={menuPlace}
              getItems={async (query) => {
                const known = [...new Set(graph.persons.flatMap((p) => shownTags(p.tags)))].sort()
                const fresh = query.trim() && !known.some((x) => x.toLowerCase() === query.trim().toLowerCase()) ? [query.trim()] : []
                return [...filterSuggestionItems(known.map((name) => ({ title: name, onItemClick: () => addTag(name) })), query), ...fresh.map((name) => ({ title: `${t('New tag')}: ${name}`, onItemClick: () => addTag(name) }))]
              }}
            />
            <MentionQuery.Provider value={mentionQuery}>
              <MentionMore.Provider value={mentionMore}>
              <SuggestionMenuController
                triggerCharacter="@"
                floatingUIOptions={menuPlace}
                suggestionMenuComponent={MentionMenu as never}
                getItems={async (query): Promise<MentionItem[]> => {
                  setMentionQuery(query)
                  const found = matchPages(pages, pageId, query, t('Untitled'))
                  setMentionMore(found.more)
                  return [
                    ...findByName(people, query).map((p): MentionItem => ({
                      title: personName(p) || t('Untitled'),
                      person: p,
                      onItemClick: () => editor.insertInlineContent([{ type: 'mention', props: { personId: p.id, label: personName(p) } }, ' ']),
                    })),
                    // The same link "Link to page" puts in: the block that holds only the page's id.
                    ...found.shown.map((m): MentionItem => ({ title: m.page.title || t('Untitled'), page: m.page, path: m.path, onItemClick: () => putPageLink(m.page.id) })),
                  ]
                }}
              />
              </MentionMore.Provider>
            </MentionQuery.Provider>
    </>
  )
}
