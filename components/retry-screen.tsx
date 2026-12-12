'use client'
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { isLang, langFromCookie, matchLanguage, setPageLang } from '@/lib/languages'
import type { Lang } from '@/lib/types'
import { LoaderMark, LOADER_CSS } from './ui/loader'

// Its own words, beside the code: this screen shows when the server cannot send anything, the tables included.
type Words = { title: string; text: string; again: string }
const WORDS: Record<Exclude<Lang, 'xx'>, Words> = {
  ru: { title: 'Архив обновляется или нет связи', text: 'Это займёт меньше минуты. Страница откроется сама, ваши данные на месте.', again: 'Открыть сейчас' },
  en: { title: 'The archive is updating or unreachable', text: 'This takes under a minute. The page reopens by itself; your data is safe.', again: 'Open now' },
  es: { title: 'El archivo se está actualizando o no responde',text: 'Tarda menos de un minuto. La página se volverá a abrir sola; tus datos están a salvo.', again: 'Abrir ahora' },
  ca: { title: "L'arxiu s'està actualitzant o no s'hi pot accedir", text: "Triga menys d'un minut. La pàgina es tornarà a obrir sola; les teves dades no s'han perdut.", again: 'Obre ara' },
  'pt-BR': { title: 'O arquivo está sendo atualizado ou está inacessível', text: 'A página abrirá assim que o arquivo voltar a responder. Se demorar, verifique sua conexão.', again: 'Tentar novamente' },
  fr: { title: 'L’archive est en cours de mise à jour ou injoignable', text: 'La page se rouvrira dès que l’archive répondra. Si cela prend du temps, vérifiez votre connexion.', again: 'Réessayer' },
  de: { title: 'Das Archiv wird aktualisiert oder ist nicht erreichbar', text: 'Die Seite öffnet sich automatisch, sobald das Archiv wieder antwortet. Prüfe bei längerer Wartezeit deine Verbindung.', again: 'Erneut versuchen' },
  it: { title: 'L’archivio è in aggiornamento o non è raggiungibile', text: 'La pagina si riaprirà appena l’archivio risponderà. Se l’attesa si prolunga, controlla la connessione.', again: 'Riprova' },
  uk: { title: 'Архів оновлюється або недоступний', text: 'Сторінка відкриється автоматично, щойно архів відповість. Якщо очікування затягнулося, перевірте з’єднання.', again: 'Спробувати ще раз' },
  pl: { title: 'Archiwum jest aktualizowane lub niedostępne', text: 'Strona otworzy się automatycznie, gdy archiwum odpowie. Jeśli trwa to dłużej, sprawdź połączenie.', again: 'Spróbuj ponownie' },
}
const subscribe = () => () => {}
const serverLang = () => null

/** The viewer's language: their cookie, then the browser, then the archive this page was drawn for. */
function pickLang(): Lang {
  let archive = document.documentElement.dataset.archiveLang
  if (!isLang(archive)) {
    try { archive = localStorage.getItem('folkbranch-archive-lang') ?? undefined } catch {}
  }
  return langFromCookie(document.cookie)
    ?? matchLanguage(navigator.languages?.join(',') ?? navigator.language, isLang(archive) ? archive : 'en')
}

/** What a person sees when the page cannot be drawn, usually for the moments a new version is being put in place. It asks the server until it answers, then reloads. */
export function RetryScreen({ onRetry }: { onRetry?: () => void }) {
  const mark = useRef<HTMLDivElement>(null)
  const lang = useSyncExternalStore(subscribe, pickLang, serverLang)
  const w = lang && WORDS[lang === 'xx' ? 'en' : lang]
  useEffect(() => { if (lang) setPageLang(lang) }, [lang])
  useEffect(() => {
    let stop = false
    const ask = async () => {
      try {
        const r = await fetch('/api/health', { cache: 'no-store' })
        if (r.ok && !stop) {
          const turn = mark.current?.querySelector('.fb-loader')?.getAnimations?.().find((a) => (a as CSSAnimation).animationName === 'fb-turn')
          if (turn) {
            const iteration = turn.effect?.getComputedTiming().currentIteration ?? 0
            turn.effect?.updateTiming({ iterations: iteration + 1 })
            await turn.finished.catch(() => {})
          }
          if (!stop) onRetry ? onRetry() : location.reload()
          return
        }
      } catch {}
      if (!stop) timer = setTimeout(ask, 2000)
    }
    let timer = setTimeout(ask, 1500)
    return () => { stop = true; clearTimeout(timer) }
  }, [onRetry])
  return (
    <main style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', background: '#f7f3ea', color: '#2a241c', font: "16px/1.45 Georgia, 'Times New Roman', serif", padding: 24, boxSizing: 'border-box' }}>
      {/* Drawn without the app's styles: the mark brings its own, and waits 0.4 s like everywhere else. */}
      <style>{LOADER_CSS}</style>
      <div role="status" aria-busy="true" style={{ maxWidth: '26rem', textAlign: 'center' }}>
        <div ref={mark} className="fb-wait" style={{ display: 'grid', placeItems: 'center', marginBottom: '1.5rem', minHeight: 67, ['--fb-a' as string]: '#2a2620', ['--fb-b' as string]: '#a4502e' }}><LoaderMark size={67} /></div>
        {w && <>
        <h1 style={{ fontSize: '1.35rem', fontWeight: 500, margin: '0 0 .4rem' }}>{w.title}</h1>
        <p style={{ margin: '0 0 1rem', color: '#5d5446', fontSize: '.95rem' }}>{w.text}</p>
        <button onClick={() => (onRetry ? onRetry() : location.reload())} style={{ padding: '.55rem 1rem', border: '1px solid #b9ae98', borderRadius: 8, background: 'transparent', color: 'inherit', font: 'inherit', cursor: 'pointer' }}>{w.again}</button>
        </>}
      </div>
    </main>
  )
}
