// What the static demo says before (and without) the app's own words: in every interface language. Read by the page
// (app/browser-demo-entry.tsx), its build (scripts/browser-demo-ui.mjs) and its offline copy (scripts/demo-prepare.js).
import type { Lang } from '../languages'

export interface DemoShellWords {
  /** A browser too old to run the page. */
  old: string
  /** The demo did not open: the button that tries again. */
  failed: string
  /** Something in the demo did not load, and the two buttons under it. */
  broken: string; again: string; reload: string
  storage: string
  /** Under the loading bar. */
  note: string
  /** The line at the top while the demo keeps nothing. */
  banner: string
  offline: { some: string; core: string; done: string; save: string }
}

export const DEMO_LANGS = ['ru', 'en', 'es', 'ca', 'uk', 'de', 'fr', 'it', 'pt-BR', 'pl'] as const satisfies readonly Lang[]
export type DemoLang = (typeof DEMO_LANGS)[number]

export const DEMO_WORDS: Record<DemoLang, DemoShellWords> = {
  ru: {
    old: 'Этот браузер слишком старый для демо. Обновите его или откройте демо в другом браузере.', failed: 'Не удалось открыть демо. Повторить',
    broken: 'Что-то в демо не загрузилось.', again: 'Повторить', reload: 'Перезагрузить',
    storage: 'Браузеру не удалось открыть локальное хранилище. Попробуйте обычное окно или другой браузер.',
    note: 'Вымышленная семья. Изменения не сохраняются.', banner: 'Демо. Не вводите личные данные. Изменения исчезнут при перезагрузке или закрытии вкладки.',
    offline: { some: 'Для работы без сети: {p}%', core: 'Без сети уже можно; догружаем {p}%', done: 'Работает без сети', save: 'Сохранить для работы без сети' },
  },
  en: {
    old: 'This browser is too old to run the demo. Update it or open the demo in another browser.', failed: 'Demo failed to load. Try again',
    broken: 'Something in the demo did not load.', again: 'Try again', reload: 'Reload',
    storage: 'The browser could not open local storage. Try a regular window or another browser.',
    note: 'A made-up family. Changes are not saved.', banner: 'Demo. Keep personal data out. Reloading or closing this tab clears your changes.',
    offline: { some: 'For offline use: {p}%', core: 'Works offline now; adding {p}%', done: 'Works offline', save: 'Save for offline use' },
  },
  es: {
    old: 'Este navegador es demasiado antiguo para la demo. Actualízalo o abre la demo en otro navegador.', failed: 'No se pudo cargar la demo. Reintentar',
    broken: 'Algo de la demo no se ha cargado.', again: 'Reintentar', reload: 'Recargar',
    storage: 'El navegador no pudo abrir el almacenamiento local. Prueba con una ventana normal u otro navegador.',
    note: 'Una familia ficticia. Los cambios no se guardan.', banner: 'Es una demo. Al recargar o cerrar la pestaña se perderán los cambios. No introduzcas datos personales.',
    offline: { some: 'Para usar sin conexión: {p}%', core: 'Ya funciona sin conexión; añadiendo {p}%', done: 'Funciona sin conexión', save: 'Guardar para usar sin conexión' },
  },
  ca: {
    old: 'Aquest navegador és massa antic per a la demo. Actualitza’l o obre la demo en un altre navegador.', failed: 'No s’ha pogut carregar la demo. Torna-ho a provar',
    broken: 'Alguna cosa de la demo no s’ha carregat.', again: 'Torna-ho a provar', reload: 'Recarrega',
    storage: 'El navegador no ha pogut obrir l’emmagatzematge local. Prova-ho en una finestra normal o amb un altre navegador.',
    note: 'Una família fictícia. Els canvis no es desen.', banner: 'És una demo. En tornar a carregar o tancar la pestanya es perdran els canvis. No hi introdueixis dades personals.',
    offline: { some: 'Per fer servir sense connexió: {p}%', core: 'Ja funciona sense connexió; afegint {p}%', done: 'Funciona sense connexió', save: 'Desa per fer servir sense connexió' },
  },
  uk: {
    old: 'Цей браузер застарий для демо. Оновіть його або відкрийте демо в іншому браузері.', failed: 'Не вдалося відкрити демо. Повторити',
    broken: 'Щось у демо не завантажилося.', again: 'Повторити', reload: 'Перезавантажити',
    storage: 'Браузер не зміг відкрити локальне сховище. Спробуйте звичайне вікно або інший браузер.',
    note: 'Вигадана родина. Зміни не зберігаються.', banner: 'Демо. Не вводьте особисті дані. Зміни зникнуть після перезавантаження або закриття вкладки.',
    offline: { some: 'Для роботи без мережі: {p}%', core: 'Без мережі вже можна; довантажуємо {p}%', done: 'Працює без мережі', save: 'Зберегти для роботи без мережі' },
  },
  de: {
    old: 'Dieser Browser ist zu alt für die Demo. Aktualisiere ihn oder öffne die Demo in einem anderen Browser.', failed: 'Die Demo wurde nicht geladen. Noch einmal versuchen',
    broken: 'Etwas in der Demo wurde nicht geladen.', again: 'Noch einmal', reload: 'Neu laden',
    storage: 'Der Browser konnte den lokalen Speicher nicht öffnen. Versuche es in einem normalen Fenster oder einem anderen Browser.',
    note: 'Eine erfundene Familie. Änderungen werden nicht gespeichert.', banner: 'Demo. Gib keine persönlichen Daten ein. Beim Neuladen oder Schließen des Tabs gehen deine Änderungen verloren.',
    offline: { some: 'Für die Offline-Nutzung: {p}%', core: 'Funktioniert schon offline; lädt noch {p}%', done: 'Funktioniert offline', save: 'Für offline speichern' },
  },
  fr: {
    old: 'Ce navigateur est trop ancien pour la démo. Mettez-le à jour ou ouvrez la démo dans un autre navigateur.', failed: 'La démo ne s’est pas chargée. Réessayer',
    broken: 'Une partie de la démo ne s’est pas chargée.', again: 'Réessayer', reload: 'Recharger',
    storage: 'Le navigateur n’a pas pu ouvrir le stockage local. Essayez une fenêtre normale ou un autre navigateur.',
    note: 'Une famille inventée. Les changements ne sont pas enregistrés.', banner: 'Démo. N’entrez pas de données personnelles. Recharger ou fermer l’onglet efface vos changements.',
    offline: { some: 'Pour l’usage hors ligne : {p}%', core: 'Fonctionne déjà hors ligne ; encore {p}%', done: 'Fonctionne hors ligne', save: 'Enregistrer pour le hors ligne' },
  },
  it: {
    old: 'Questo browser è troppo vecchio per la demo. Aggiornalo o apri la demo con un altro browser.', failed: 'La demo non si è caricata. Riprova',
    broken: 'Qualcosa nella demo non si è caricato.', again: 'Riprova', reload: 'Ricarica',
    storage: 'Il browser non è riuscito ad aprire l’archiviazione locale. Prova una finestra normale o un altro browser.',
    note: 'Una famiglia inventata. Le modifiche non vengono salvate.', banner: 'Demo. Non inserire dati personali. Ricaricando o chiudendo la scheda le modifiche si perdono.',
    offline: { some: 'Per l’uso offline: {p}%', core: 'Funziona già offline; ancora {p}%', done: 'Funziona offline', save: 'Salva per l’uso offline' },
  },
  'pt-BR': {
    old: 'Este navegador é antigo demais para a demonstração. Atualize-o ou abra a demonstração em outro navegador.', failed: 'A demonstração não carregou. Tentar de novo',
    broken: 'Algo na demonstração não carregou.', again: 'Tentar de novo', reload: 'Recarregar',
    storage: 'O navegador não conseguiu abrir o armazenamento local. Tente uma janela normal ou outro navegador.',
    note: 'Uma família inventada. As alterações não são salvas.', banner: 'Demonstração. Não coloque dados pessoais. Recarregar ou fechar a aba apaga suas alterações.',
    offline: { some: 'Para usar sem conexão: {p}%', core: 'Já funciona sem conexão; faltam {p}%', done: 'Funciona sem conexão', save: 'Salvar para usar sem conexão' },
  },
  pl: {
    old: 'Ta przeglądarka jest zbyt stara na demo. Zaktualizuj ją albo otwórz demo w innej przeglądarce.', failed: 'Demo się nie wczytało. Spróbuj ponownie',
    broken: 'Coś w demo się nie wczytało.', again: 'Spróbuj ponownie', reload: 'Odśwież',
    storage: 'Przeglądarka nie mogła otworzyć pamięci lokalnej. Spróbuj w zwykłym oknie albo innej przeglądarce.',
    note: 'Wymyślona rodzina. Zmiany nie są zapisywane.', banner: 'Demo. Nie wpisuj danych osobowych. Odświeżenie lub zamknięcie karty usunie twoje zmiany.',
    offline: { some: 'Do pracy bez sieci: {p}%', core: 'Działa już bez sieci; dociągamy {p}%', done: 'Działa bez sieci', save: 'Zapisz do pracy bez sieci' },
  },
}
