/** Some browser profiles refuse OPFS, including certain private browsing environments. */
export function storageOpenStatus(error: unknown): number | undefined {
  const name = (error as { name?: unknown } | null)?.name
  return name === 'UnknownError' || name === 'NotAllowedError' || name === 'SecurityError' ? 503 : undefined
}

export function storageUnavailableMessage(language: 'en' | 'ru' | 'es' | 'ca') {
  if (language === 'es') return 'El navegador no pudo abrir el almacenamiento local. Prueba con una ventana normal u otro navegador.'
  if (language === 'ca') return 'El navegador no ha pogut obrir l’emmagatzematge local. Prova-ho en una finestra normal o amb un altre navegador.'
  return language === 'ru'
    ? 'Браузеру не удалось открыть локальное хранилище. Попробуйте обычное окно или другой браузер.'
    : 'The browser could not open local storage. Try a regular window or another browser.'
}
