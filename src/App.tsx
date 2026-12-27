/**
 * Racine de l'application : choisit l'interface selon l'adresse et l'écran, et
 * garde l'adresse à jour pour le partage.
 */
import { lazy, Suspense, useEffect, useMemo } from 'react'
import type { Building } from '../shared/types.ts'
import { useCampus } from './hooks/useCampus.ts'
import { useMediaQuery } from './hooks/useMediaQuery.ts'
import { STRINGS } from './i18n/strings.ts'
import { DesktopLayout } from './layouts/DesktopLayout.tsx'
import { MobileLayout } from './layouts/MobileLayout.tsx'
import { AppProvider, useApp, type AppState } from './state/AppContext.tsx'
import { Router } from './utils/routing.ts'
import { fromQuery, toQuery } from './utils/url.ts'

const KioskLayout = lazy(() => import('./layouts/KioskLayout.tsx').then((module) => ({ default: module.KioskLayout })))
const AdminLayout = lazy(() => import('./admin/AdminLayout.tsx').then((module) => ({ default: module.AdminLayout })))

const kioskId = /^\/borne(?:\/([^/]*))?\/?$/.exec(location.pathname)
const isAdmin = /^\/admin\/?$/.test(location.pathname)

/** Interface publique, avec adresse partageable. */
function PublicApp() {
  const { state, dispatch, findPlace } = useApp()
  const isMobile = useMediaQuery('(max-width: 820px), (max-height: 500px)')

  useEffect(() => {
    history.replaceState(null, '', location.pathname + toQuery(state))
  }, [state])

  // ouverture d'un lien vers un lieu : l'afficher
  useEffect(() => {
    const place = findPlace(state.selected)
    if (place) dispatch({ type: 'select', place })
    // seulement à l'arrivée sur la page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return isMobile ? <MobileLayout /> : <DesktopLayout />
}

export function App({ building }: { building: Building }) {
  const { campus, overrides, accept, settled } = useCampus(building)
  const router = useMemo(() => new Router(campus.building), [campus.building])
  const initial = useMemo<Partial<AppState>>(() => {
    const shared = fromQuery(location.search, navigator.language)
    return kioskId ? { lang: 'fr' } : isAdmin ? { lang: shared.lang, view: '2d' } : shared
  }, [])
  // une borne ou un lien partagé peut dépendre des données du serveur
  if (!settled) return <p className="loading">{STRINGS[initial.lang ?? 'fr'].loading}</p>
  const kiosk = kioskId?.[1] ? (campus.kiosks.get(decodeURIComponent(kioskId[1])) ?? null) : null

  return (
    <AppProvider campus={campus} router={router} initial={initial} kiosk={kiosk}>
      {kioskId?.[1] && !kiosk && <p className="notice">{STRINGS.fr.kioskUnknown}</p>}
      <Suspense>{kioskId ? <KioskLayout /> : isAdmin ? <AdminLayout overrides={overrides} onSaved={accept} /> : <PublicApp />}</Suspense>
    </AppProvider>
  )
}
