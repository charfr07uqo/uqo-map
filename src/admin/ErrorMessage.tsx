/** Message d'erreur de l'administration, à partir du code reçu. */
import { useApp } from '../state/AppContext.tsx'

export function ErrorMessage({ code }: { code: string }) {
  const { t } = useApp()
  return code ? (
    <p className="error" role="alert">
      {t.errors[code] ?? t.errors.unknown}
    </p>
  ) : null
}
