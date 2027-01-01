'use client'
// The page's own kinds of text: a mention, the "not verified" mark, a source, a #tag, and the blocks a page can hold.
import { BlockNoteSchema, defaultInlineContentSpecs } from '@blocknote/core'
import { createReactInlineContentSpec } from '@blocknote/react'
import { TriangleAlert } from 'lucide-react'
import { translate } from '@/lib/i18n'
import { pageLang } from '@/lib/languages'
import { INLINE_CONFIGS } from '@/lib/page-schema'
import { blockSpecs as fileBlockSpecs } from '../editor-blocks'
import { PageLinkBlock } from '../page-link-block'

const Mention = createReactInlineContentSpec(
  INLINE_CONFIGS.mention,
  {
    render: (props) => (
      <span className="mention-chip" data-mention={props.inlineContent.props.personId}><span className="mention-at">@</span>{props.inlineContent.props.label}</span>
    ),
  },
)

/** A mark on a paragraph: nobody has checked this yet. */
const Unverified = createReactInlineContentSpec(
  INLINE_CONFIGS.unverified,
  { render: () => <span className="mark-chip unverified"><TriangleAlert size={12} className="me-1 inline -mt-0.5" aria-hidden /> {translate(typeof document !== 'undefined' ? pageLang() : 'ru', 'not verified')}</span> },
)

/** A link from a paragraph to one of this person's sources. */
const Citation = createReactInlineContentSpec(
  INLINE_CONFIGS.citation,
  { render: (props) => <span className="mark-chip" data-citation={props.inlineContent.props.sourceId}>{props.inlineContent.props.label}</span> },
)

const TAG_COLORS = 6
/** The same tag keeps its colour everywhere. */
const tagColor = (name: string) => [...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % TAG_COLORS

/** A #tag in the text; it also joins the person's groups, so the chart can filter by it. */
const Tag = createReactInlineContentSpec(
  INLINE_CONFIGS.tag,
  { render: (props) => <span className={`tag-chip tag-${tagColor(props.inlineContent.props.name)}`}>{props.inlineContent.props.name}</span> },
)

export const schema = BlockNoteSchema.create({ inlineContentSpecs: { ...defaultInlineContentSpecs, mention: Mention, unverified: Unverified, citation: Citation, tag: Tag }, blockSpecs: { ...fileBlockSpecs, pageLink: PageLinkBlock() } })
