// The last line of the static demo: an error nothing else caught leaves a way to go on, never a blank page. Its parts load
// one by one (components/lazy.tsx), so this is for the unforeseen.
import { Component, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'

const WORDS = {
  ru: { text: 'Что-то в демо не загрузилось.', again: 'Повторить', reload: 'Перезагрузить' },
  en: { text: 'Something in the demo did not load.', again: 'Try again', reload: 'Reload' },
  es: { text: 'Algo de la demo no se ha cargado.', again: 'Reintentar', reload: 'Recargar' },
  ca: { text: 'Alguna cosa de la demo no s’ha carregat.', again: 'Torna-ho a provar', reload: 'Recarrega' },
}

export class DemoBoundary extends Component<{ lang: keyof typeof WORDS; children: ReactNode }, { failed: number; shown: boolean }> {
  state = { failed: 0, shown: false }
  static getDerivedStateFromError() { return { shown: true } }
  componentDidCatch(error: unknown) { console.error(error); this.setState((s) => ({ failed: s.failed + 1 })) }
  render() {
    if (!this.state.shown) return this.props.children
    const w = WORDS[this.props.lang]
    return (
      <div role="alert" style={{ display: 'grid', placeContent: 'center', gap: 12, height: '100%', padding: 24, textAlign: 'center', font: '16px/1.5 system-ui' }}>
        <p>{w.text}</p>
        {/* A second failure is one that drawing again will not cure; reloading loses the visitor's changes, so it is offered, not done. */}
        <Button variant="secondary" className="justify-self-center" onClick={() => (this.state.failed > 1 ? location.reload() : this.setState({ shown: false }))}>{this.state.failed > 1 ? w.reload : w.again}</Button>
      </div>
    )
  }
}
