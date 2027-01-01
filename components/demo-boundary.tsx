// The last line of the static demo: an error nothing else caught leaves a way to go on, never a blank page. Its parts load
// one by one (components/lazy.tsx), so this is for the unforeseen.
import { Component, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { DEMO_WORDS, type DemoLang } from '@/lib/browser-demo/words'

export class DemoBoundary extends Component<{ lang: DemoLang; children: ReactNode }, { failed: number; shown: boolean }> {
  override state = { failed: 0, shown: false }
  static getDerivedStateFromError() { return { shown: true } }
  override componentDidCatch(error: unknown) { console.error(error); this.setState((s) => ({ failed: s.failed + 1 })) }
  override render() {
    if (!this.state.shown) return this.props.children
    const w = DEMO_WORDS[this.props.lang]
    return (
      <div role="alert" style={{ display: 'grid', placeContent: 'center', gap: 12, height: '100%', padding: 24, textAlign: 'center', font: '16px/1.5 system-ui' }}>
        <p>{w.broken}</p>
        {/* A second failure is one that drawing again will not cure; reloading loses the visitor's changes, so it is offered, not done. */}
        <Button variant="secondary" className="justify-self-center" onClick={() => (this.state.failed > 1 ? location.reload() : this.setState({ shown: false }))}>{this.state.failed > 1 ? w.reload : w.again}</Button>
      </div>
    )
  }
}
