// lib/util/html.ts: the one escaper for the HTML and SVG the app writes as text (person sheet, family file, chart picture).
import { expect, it } from 'vitest'
import { escapeHtml } from '../lib/util/html'

it('turns every character that could end a text or an attribute into a reference, and nothing else', () => {
  expect(escapeHtml(`O'Brien & "Sons" <Jr>`)).toBe('O&#39;Brien &amp; &quot;Sons&quot; &lt;Jr&gt;')
  expect(escapeHtml('Анна Ивановна, 1876–1951')).toBe('Анна Ивановна, 1876–1951')
  // Already escaped text is text too: the ampersand is escaped again, so what a person typed is shown as typed.
  expect(escapeHtml('&amp;')).toBe('&amp;amp;')
})
