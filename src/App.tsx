/**
 * Racine de l'application : choisit l'interface selon l'adresse et l'écran, et
 * garde l'adresse à jour pour le partage.
 */
import { lazy, Suspense, useEffect, useState } from 'react'
import { DEFAULT_BUILDING } from '../shared/sites.ts'
import type { Building } from '../shared/types.ts'
import { hasPlan, loadBuilding } from './data/load.ts'
import { useMediaQuery } from './hooks/useMediaQuery.ts'
import { useOverrides } from './hooks/useOverrides.ts'
import { STRINGS } from './i18n/strings.ts'
import { DesktopLayout } from './layouts/DesktopLayout.tsx'
import { MobileLayout } from './layouts/MobileLayout.tsx'
import { AppProvider, useApp, type AppState } from './state/AppContext.tsx'
import { fromQuery, toQuery } from './utils/url.ts'

const KioskLayout = lazy(() => import('./layouts/KioskLayout.tsx').then((module) => ({ default: module.KioskLayout })))
const AdminLayout = lazy(() => import('./admin/AdminLayout.tsx').then((module) => ({ default: module.AdminLayout })))

const kioskId = /^\/borne(?:\/([^/]*))?\/?$/.exec(location.pathname)
const isAdmin = /^\/admin\/?$/.test(location.pathname)

/** État de départ, lu dans l'adresse. */
function readAddress(): Partial<AppState> & { building: string } {
  const shared = fromQuery(location.search, navigator.language)
  // l'administration ne modifie que les pavillons dont le plan existe
  if (isAdmin) return { lang: shared.lang, view: '2d', building: hasPlan(shared.building) ? shared.building : DEFAULT_BUILDING }
  return kioskId ? { lang: 'fr', building: DEFAULT_BUILDING } : shared
}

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

export function App() {
  const { overrides, accept, settled } = useOverrides()
  const [address] = useState(readAddress)
  const [first, setFirst] = useState<{ id: string; building: Building } | null>(null)
  const [failed, setFailed] = useState(false)
  const kiosk = (kioskId?.[1] && overrides.kiosks.find((item) => item.id === decodeURIComponent(kioskId[1]))) || null
  // une borne dit dans quel pavillon elle se trouve une fois les données du serveur reçues
  const id = kioskId ? (settled ? (kiosk?.building ?? address.building) : null) : address.building

  useEffect(() => {
    if (!id) return
    let active = true
    loadBuilding(id).then(
      (building) => active && setFirst({ id, building }),
      (error: unknown) => {
        console.error(error)
        if (active) setFailed(true)
      },
    )
    return () => {
      active = false
    }
  }, [id])

  const t = STRINGS[address.lang ?? 'fr']
  if (failed) return <p className="loading">{t.loadFailed}</p>
  // une borne ou un lien partagé peut dépendre des données du serveur
  if (!settled || !first || first.id !== id) return <p className="loading">{t.loading}</p>

  return (
    <AppProvider key={first.id} overrides={overrides} first={first.building} initial={{ ...address, building: first.id }} kiosk={kiosk}>
      {kioskId?.[1] && !kiosk && <p className="notice">{STRINGS.fr.kioskUnknown}</p>}
      <Suspense>{kioskId ? <KioskLayout /> : isAdmin ? <AdminLayout overrides={overrides} onSaved={accept} /> : <PublicApp />}</Suspense>
    </AppProvider>
  )
}
