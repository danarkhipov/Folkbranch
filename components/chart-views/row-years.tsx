import type { CSSProperties } from 'react'
import { yearLabelGap, type birthRanges } from '@/lib/graph/row-years'
import { useT } from '@/lib/client'

/** Screen coordinates keep the captions at reading size as the chart moves behind them. */
export function RowYears({ rows, inset }: { rows: ReturnType<typeof birthRanges>; inset: number }) {
  const t = useT()
  return (
    <ol aria-label={t('Birth years by row')} className="row-years pointer-events-none absolute inset-y-0 text-xs font-medium tabular-nums text-ink" style={{ left: inset }}>
      {rows.map(({ y, text, center }, i) => (
        <li aria-label={text} key={y} style={{
          '--row-y': `${center}px`,
          '--label-gap': yearLabelGap(rows, i),
        } as CSSProperties}>
          <span aria-hidden data-pair={text.includes('–') ? '' : undefined}>{text.split('–').map(year => <span key={year}>{year}</span>)}</span>
        </li>
      ))}
    </ol>
  )
}
