import { cn } from "@/lib/utils"
import { translate } from "@/lib/i18n"
import { pageLang } from "@/lib/languages"
import { Loader2Icon } from "lucide-react"

/** Works where there is no app context (sign-in screens, the loading page): the word comes from the page's language, as in DialogControl. */
const loading = () => (typeof document === "undefined" ? "Loading" : translate(pageLang(), "Loading"))

function Spinner({ className, ...props }: React.ComponentProps<"svg">) {
  return (
    <Loader2Icon
      role="status"
      aria-label={loading()}
      suppressHydrationWarning
      className={cn("size-4 animate-spin", className)}
      {...props}
    />
  )
}

export { Spinner }
