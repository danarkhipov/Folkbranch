import type { ReactNode } from 'react'
import type { Heading } from '@/lib/page-tree'
import type { PageMeta } from '@/lib/types'
import type { PageActions } from '../page-menu'

export interface EditorProps {
  personId: string
  onChanged: () => void
  /** The page's headings, each time they change, for its contents. */
  onHeadings?: (headings: Heading[]) => void
  /** A page just created: the cursor starts in its title. */
  focusTitle?: boolean
  /** Somebody typed in the title or the text. */
  onEdited?: () => void
  /** The person's pages, and what can be done with one: the page's own menu, its icon, the pages inside it and the links to pages. */
  pages: PageMeta[]
  actions: PageActions
  /** The page's own "…" menu by its title: only when the list of pages, which has the same menu on each row, is out of sight. */
  pageMenu?: boolean
  /** The buttons that stand in the row of the title: the way to the list of pages and the contents. */
  tools?: ReactNode
  /** On a phone the ways to other pages are one line under the title, and the buttons of the title are one menu. */
  phone?: boolean
  onList?: () => void
  contents?: ReactNode
  /** The title as it stands here, each time it changes. */
  onTitle?: (title: string) => void
}
