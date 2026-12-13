// Static demo screens cannot use Next's server router.
export function useRouter() {
  return { refresh: () => window.location.reload(), push: (url: string) => { window.location.href = url }, replace: (url: string) => window.location.replace(url), back: () => window.history.back() }
}
