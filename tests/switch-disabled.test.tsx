// A switch that cannot be turned is hollow, and the words beside it stay readable (components/ui/switch.tsx).
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { SwitchRow } from '../components/ui/switch'

const row = (disabled: boolean) => renderToStaticMarkup(createElement(SwitchRow, { title: 'Allow readers', description: 'Readers can ask', checked: true, disabled, onChange: () => {} }))

it('does not fade the name and the reason of a switch that is held', () => {
  expect(row(true)).not.toContain('opacity-50')
  expect(row(true)).toContain('disabled:data-[state=checked]:before:bg-transparent')
  expect(row(true)).toMatch(/<button[^>]*disabled=""/)
  expect(row(true)).not.toContain('cursor-pointer')
  expect(row(false)).toContain('cursor-pointer')
})
